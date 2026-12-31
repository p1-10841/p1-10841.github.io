// Verifica leggera delle sole voci pubblicabili. Non legge né esporta il corpo delle pagine.
// Il marker pubblico è un HMAC opaco, aggiornato soltanto con un deploy del sito riuscito.
import { createHmac } from 'node:crypto';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const API = 'https://api.notion.com/v1';
const MARKER = 'public/notion-sync-sha256.txt';
const SHA256 = /^[a-f0-9]{64}$/;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

// Le condizioni valgono anche per l'importatore. Il caso sconosciuto fallisce chiuso.
export function publicationGate(section) {
  const { stop, publish, status } = section.properties || {};
  if (publish) {
    if (stop || !status || Object.hasOwn(section, 'only') || !Array.isArray(section.publishStates) || !section.publishStates.length ||
        section.publishStates.some((state) => typeof state !== 'string' || !state)) {
      throw new Error('invalid positive publication gate');
    }
    const states = section.publishStates;
    return {
      columns: [publish, status],
      filter: { and: [
        { property: publish, checkbox: { equals: true } },
        { or: states.map((state) => ({ property: status, status: { equals: state } })) },
      ] },
      accepts: (props) => props?.[publish]?.checkbox === true && states.includes(props?.[status]?.status?.name),
    };
  }
  if (!stop || status || section.publishStates) throw new Error('invalid publication gate');
  const open = { property: stop, checkbox: { equals: false } };
  if (!Object.hasOwn(section, 'only')) {
    return { columns: [stop], filter: open, accepts: (props) => props?.[stop]?.checkbox === false };
  }
  // Più sezioni possono leggere la stessa raccolta: ognuna prende solo le voci con il suo valore.
  const { property, value } = section.only ?? {};
  if ([property, value].some((text) => typeof text !== 'string' || !text)) throw new Error('invalid section filter');
  return {
    columns: [stop, property],
    filter: { and: [open, { property, select: { equals: value } }] },
    accepts: (props) => props?.[stop]?.checkbox === false && props?.[property]?.select?.name === value,
  };
}

export async function collectMetadata(sections, query) {
  if (!Array.isArray(sections) || sections.length === 0) throw new Error('no Notion sections configured');
  const snapshot = [];
  const slugs = new Set();

  for (const section of sections) {
    if (!section.slug || slugs.has(section.slug) || !UUID.test(section.dataSource)) throw new Error('invalid Notion section');
    slugs.add(section.slug);
    const gate = publicationGate(section);
    const columns = new URLSearchParams(gate.columns.map((name) => ['filter_properties', name]));
    const pages = new Map();
    const cursors = new Set();
    let cursor = null;
    let unavailable = false;
    do {
      let response;
      try {
        response = await query(`/data_sources/${section.dataSource}/query?${columns}`, {
          filter: gate.filter,
          page_size: 100,
          ...(cursor ? { start_cursor: cursor } : {}),
        });
      } catch (error) {
        // Una nuova raccolta non connessa ha la stessa semantica dell'importatore.
        if (section.onboarding && !cursor && [403, 404].includes(error.status)) {
          unavailable = true;
          break;
        }
        throw error;
      }
      if (!Array.isArray(response?.results) || typeof response?.has_more !== 'boolean' ||
          response.request_status?.type === 'incomplete') throw new Error('incomplete Notion metadata');
      for (const page of response.results) {
        if (!gate.accepts(page.properties)) throw new Error('unconfirmed publication metadata');
        if (page.archived === true || page.in_trash === true || !UUID.test(page.id) ||
            typeof page.last_edited_time !== 'string' || Number.isNaN(Date.parse(page.last_edited_time)) ||
            pages.has(page.id)) throw new Error('invalid or duplicate Notion metadata');
        pages.set(page.id, page.last_edited_time);
      }
      if (!response.has_more) { cursor = null; break; }
      cursor = response.next_cursor;
      if (typeof cursor !== 'string' || !cursor || cursors.has(cursor)) throw new Error('invalid Notion cursor');
      cursors.add(cursor);
    } while (cursor);
    snapshot.push([section.slug, unavailable ? null : [...pages].sort(([a], [b]) => a.localeCompare(b))]);
  }
  return snapshot.sort(([a], [b]) => a.localeCompare(b));
}

export function fingerprint(snapshot, codeSha, token) {
  if (typeof token !== 'string' || !token || !/^[a-f0-9]{40}$/i.test(codeSha)) throw new Error('missing sync credentials or code revision');
  return createHmac('sha256', token)
    .update(JSON.stringify(['notion-sync-v1', codeSha, snapshot]))
    .digest('hex');
}

export function requiresBuild(current, published, force = false) {
  if (!SHA256.test(current)) throw new Error('invalid current fingerprint');
  return force || !SHA256.test(published ?? '') || current !== published;
}

function notionQuery(token, fetchImpl = fetch) {
  return async (path, body) => {
    for (let tries = 4; tries > 0; tries--) {
      const response = await fetchImpl(`${API}${path}`, {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2026-12-01', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      if ((response.status === 429 || response.status >= 500) && tries > 1) {
        await new Promise((done) => setTimeout(done, 1000 * Math.min(30, Math.max(1, Number(response.headers.get('retry-after')) || 2))));
        continue;
      }
      if (!response.ok) throw Object.assign(new Error(`Notion answered ${response.status}`), { status: response.status });
      return response.json();
    }
  };
}

async function deployedFingerprint() {
  // Mai inviare la chiave Notion al sito. URL fisso e cache-buster non sensibile.
  const url = new URL('https://p1-10841.github.io/notion-sync-sha256.txt');
  url.searchParams.set('check', String(Date.now()));
  const response = await fetch(url, {
    redirect: 'error', cache: 'no-store', headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 404) return null; // primo deploy dopo l'introduzione del marker
  if (!response.ok) throw new Error(`Published marker answered ${response.status}`);
  const marker = (await response.text()).trim();
  return SHA256.test(marker) ? marker : null;
}

async function main(mode) {
  if (!['check', 'verify'].includes(mode)) throw new Error('use check or verify');
  const { NOTION_TOKEN: token, SITE_SHA: sha, GITHUB_OUTPUT: output, FORCE_SYNC: force } = process.env;
  if (!token || !sha) throw new Error('NOTION_TOKEN or SITE_SHA missing');
  const { sections } = JSON.parse(await readFile('src/data/notion.json', 'utf8'));
  const current = fingerprint(await collectMetadata(sections, notionQuery(token)), sha, token);

  if (mode === 'verify') {
    // Impedisce di pubblicare una build nata da uno snapshot che è cambiato durante l'importazione.
    if (current !== (await readFile(MARKER, 'utf8')).trim()) throw new Error('Notion changed during build; next poll will retry');
    console.log('Notion metadata stable.');
    return;
  }
  if (!output) throw new Error('GITHUB_OUTPUT is missing');
  const changed = force === 'true' || requiresBuild(current, await deployedFingerprint());
  if (changed) await writeFile(MARKER, current + '\n');
  await appendFile(output, `changed=${changed}\n`);
  console.log(changed ? 'Site sync required.' : 'No public metadata changes; build skipped.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv[2]);
}
