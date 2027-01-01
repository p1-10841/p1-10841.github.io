import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, cp, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { familyOf, firstSentences, publicText } from '../scripts/notion-text.mjs';

const { sections: [section] } = JSON.parse(await readFile('src/data/notion.json', 'utf8'));
const h = (level, text) => `<h${level} color="blue">\n${text}\n</h${level}>`;
const story = [
  h(1, 'Cosa cambia'), '<b>Un titolo.</b>',
  'La <b>4.1</b> corregge <code>/proc</code>. [Note](https://example.com/a?utm_source=chatgpt.com)',
  '[Bollettino o risposta originale](https://chatgpt.com/dots?id=segreto) · 2026-12-16',
  '<callout icon="x" color="gray_bg">\nScheda d’archivio privata.\n</callout>',
  h(2, 'Aggiornamenti e fonti'), h(3, '2026-12-10 · 08:05 CET'), 'Un aggiornamento.',
  h(3, 'Bollettini e documentazione'), '- [Fonte](https://example.com/b)',
  h(2, 'Controllo difensivo per l’agente'), 'Controllo privato.', '<b>Esito:</b> riservato.',
].join('\n\n');

test('escono solo le sezioni previste', () => {
  const { body, held } = publicText(story, 'Un titolo', section);
  assert.equal(held, null);
  assert.equal(body, [
    '<h2>Cosa cambia</h2>', '<p>La <b>4.1</b> corregge <code>/proc</code>. <a href="https://example.com/a">Note</a></p>',
    '<h2>Aggiornamenti e fonti</h2>', '<h3>2026-12-10 · 08:05 CET</h3>', '<p>Un aggiornamento.</p>',
    '<h3>Bollettini e documentazione</h3>', '<ul><li><a href="https://example.com/b">Fonte</a></li></ul>',
  ].join('\n'));
});

test('una sezione sconosciuta resta fuori, anche con titoli Markdown', () => {
  const { body } = publicText('Prima.\n\n# Cosa cambia\nPubblico.\n## Chi è coinvolto e controllo difensivo\nPrivato.\n### Altro\nPrivato.', 'T', section);
  assert.equal(body, '<h2>Cosa cambia</h2>\n<p>Pubblico.</p>');
});

test('un titolo dentro un sottotitolo escluso non riapre la sezione', () => {
  const { body } = publicText('# Aggiornamenti e fonti\n### 2026-12-10\nUno.\n### Note interne\nPrivato.\n#### 2026-12-11\nPrivato.\n#### Bollettini e documentazione\nSotto il titolo escluso.\n### 2026-12-12\nDue.', 'T', section);
  assert.equal(body, '<h2>Aggiornamenti e fonti</h2>\n<h3>2026-12-10</h3>\n<p>Uno.</p>\n<h3>2026-12-12</h3>\n<p>Due.</p>');
});

test('una notizia che nomina Mattia o una chat si ferma', () => {
  for (const text of [
    'Nessun controllo sul Pixel di Brus.',
    'Scrive M. Bruscia.',
    'Profilo: mattiabestiaccia.',
    'Profilo: p1-10841.',
    'Profilo: bruscia95.',
    'Vedi https://chatgpt.com/dots?id=1',
    'Vedi <https://chatgpt.com/c/1>.',
    'Vedi <mention url="https://app.notion.com/p/abc">Registro interno</mention>.',
    '<page url="https://app.notion.com/p/x">Piano clienti</page>',
    '[Conversazione](https://chat.openai.com/c/1)',
    '[Conversazione](https://%63laude.ai/chat/1)',
    '[Conversazione](https://claude.ai/share/1)',
    '[Conversazione](https://claude.ai/project/1)',
    '[Conversazione](https://gemini.google.com/share/1)',
    '[Conversazione](https://gemini.google.com/app/abc)',
    '[Conversazione](https://g.co/gemini/share/1)',
    '[Pagina](https://workspace.notion.site/x)',
    '![Fonte [Chat](https://chatgpt.com/c/1)](https://prod-files-secure.s3.us-west-2.amazonaws.com/a.png)',
    '![Pagina](https://www.notion.so/p/x)',
    '### 2026-12-24 <mention url="https://app.notion.com/p/x">Registro</mention>',
  ]) {
    assert.match(publicText(`# Cosa cambia\n${text}`, 'T', section).held, /private/, text);
  }
  assert.match(publicText('# Cosa cambia\nTesto.', 'Di Bruscia', section).held, /private/);
  assert.match(publicText('# Altro\nTesto.', 'T', section).held, /no public/);
  assert.equal(publicText('# Cosa cambia\nBruschetta.', 'T', section).held, null);
  assert.equal(publicText('# Cosa cambia\n[Prodotto](https://claude.ai/code)', 'T', section).held, null);
});

test('i riferimenti privati codificati si fermano anche con sequenze malformate', () => {
  const redirect = 'https://www.google.com/url?q=https%3A%2F%2Fchatgpt.com%2Fshare%2F1';
  for (const raw of [
    `[Conversazione](${redirect})`,
    '[Conversazione](https://claude.ai/%63hat/1)',
    '[Conversazione](https://example.com/?next=%2563laude.ai%252Fchat%252F1)',
    '[Conversazione](https://example.com/?next=%25252563laude.ai%2525252Fchat%2525252F1)',
    '[Conversazione](https://gemini.google.com/u/1/app/abc)',
    '[Conversazione](https://example.com/?q=%FF%2Fchatgpt.com%2Fc%2F1&bad=%xx)',
    `![Fonte [Conversazione](${redirect})](https://prod-files-secure.s3.us-west-2.amazonaws.com/a.png)`,
    `### 2026-12-24 [Conversazione](${redirect})`,
    `<code>${redirect}</code>`,
  ]) {
    assert.match(publicText(`# Cosa cambia\n${raw}`, 'T', section).held, /private/, raw);
  }
  assert.match(publicText('# Cosa cambia\nTesto.', redirect, section).held, /private/);
  assert.match(publicText('# Cosa cambia\nTesto.', 'T', section, 'notizia-%4Dattia').held, /private/);
  assert.equal(publicText('# Cosa cambia\nEsempio non privato: %FF%xx.', 'T', section).held, null);
});

test('un riferimento privato sotto moltissimi livelli di codifica ferma solo la sua voce', () => {
  const address = `https://example.com/?next=%${'25'.repeat(30_000)}63hatgpt.com/c/1`;
  assert.match(publicText(`# Cosa cambia\n[Conversazione](${address})`, 'T', section).held, /private/);
});

test('il filtro scarta le etichette anche dopo un segno di minore letterale', () => {
  for (const raw of [
    '- Versioni \\< 4.1 esposte\n- Esito: riservato, <b>telefono</b> aggiornato',
    'Versioni \\< 4.1. Esito: riservato, vedi <b>nota</b>.',
    '```\n< in\nEsito: riservato\n> out\n```',
    '<b>Esito</b>: riservato.',
  ]) {
    const { body, held } = publicText(`# Cosa cambia\nTesto pubblico.\n\n${raw}`, 'T', section);
    assert.equal(held, null, raw);
    assert.equal(body, '<h2>Cosa cambia</h2>\n<p>Testo pubblico.</p>', raw);
  }
});

test('il tracciamento di un indirizzo pubblico non ferma la notizia', () => {
  const { body, held } = publicText([
    '# Cosa cambia',
    '[https://e.com/a?utm_source=chatgpt.com](https://e.com/a?utm_source=chatgpt.com)',
    'Vedi https://e.com/a?utm_source=chatgpt.com.',
    'Vedi https://e.com/a?x=1&utm_source=chatgpt.com ora.',
  ].join('\n\n'), 'T', section);
  assert.equal(held, null);
  assert.match(body, /<a href="https:\/\/e\.com\/a">/);
  assert.match(publicText('# Cosa cambia\n[Vai](https://chatgpt.com/c/1?utm_source=chatgpt.com)', 'T', section).held, /private/);
});

test('il testo visibile del titolo non si ripete nel corpo', () => {
  const { body, held } = publicText([
    '# Cosa cambia', '<b>L\'aggiornamento di Q&A: "a \\< b".</b>', 'Dettagli.',
  ].join('\n\n'), 'L\'aggiornamento di Q&A: "a < b"', section);
  assert.equal(held, null);
  assert.equal(body, '<h2>Cosa cambia</h2>\n<p>Dettagli.</p>');
});

test('i contenitori esclusi non pubblicano il contenuto né cambiano sezione', () => {
  const { body, held } = publicText([
    '<toggle\n heading="h2">Controllo\n\n# Cosa cambia\nPrivato.\n</toggle>',
    '<!--\n# Cosa cambia\nPrivato.\n-->',
    '# Cosa cambia', 'Pubblico.',
    '<callout>\n<callout>\nPrivato.\n</callout>\n\nPrivato.\n</callout>Ancora pubblico.',
  ].join('\n\n'), 'T', section);
  assert.equal(held, null);
  assert.equal(body, '<h2>Cosa cambia</h2>\n<p>Pubblico.</p>\n<p>Ancora pubblico.</p>');
});

test('i formati sconosciuti fermano la voce senza perdere testo in silenzio', () => {
  for (const raw of [
    'Vedi <mention url="collection://1">Registro interno</mention>.',
    'Scritto da <mention url="user://1">Anna Rossi</mention>.',
    'Chiesto da <mention url="user://1" /> ieri.',
    '### 2026-12-24 <mention url="user://1">Autore</mention>',
    '<toggle heading="h2">Controllo\n\nPrivato.\n</toggle>',
    '<details><summary>Note interne</summary>\n\nPrivato.\n</details>',
    '<columns><column>\n\t\t## Note interne\n\t\tPrivato.\n</column></columns>',
    '<synced-block>\n<h2 color="blue">Note interne</h2>\nPrivato.\n</synced-block>',
    '- Voce\n\t## Note interne\n\tPrivato.',
    '- ## Note interne\n\tPrivato.',
    '1. <h2>Cosa cambia</h2>\n   Privato.',
    '> ## Note interne\n> Privato.',
    'Note interne\n---\nPrivato.',
    '<quote color="red">Aggiorna subito.</quote>',
    '<table header-row="true"><tr><td>Versione</td></tr></table>',
    '| Prodotto | Versione |\n| --- | --- |\n| Foo | 1.2 |',
    '- [ ] Da verificare',
    '- [x] Verificato',
    '<ul><li>[x] Verificato</li></ul>',
    '$$\nx + y\n$$',
    'Fonte [^https://example.com/doc].',
    'Scade il <date start="2026-12-31" /> per tutti.',
    'Usa <nome utente> qui.',
    '<b>Testo mai chiuso.',
    '<callout>Riquadro mai chiuso.',
    'Prima ![Schema](https://prod-files-secure.s3.us-west-2.amazonaws.com/a.png) poi.',
  ]) {
    assert.deepEqual(publicText(`# Cosa cambia\nPrima.\n\n${raw}\n\n## Aggiornamenti e fonti\nDopo.`, 'T', section),
      { body: '', images: [], held: 'uses a format the site does not know' }, raw);
  }
});

test('le varianti Markdown fuori formato fermano la voce', () => {
  for (const raw of [
    '~~~\nTesto\n~~~',
    '* Una voce',
    '+ Una voce',
    '- Una voce\n+ Un’altra voce',
    '[Fonte](https://example.com/a "Titolo")',
    '[Fonte](<https://example.com/a> \'Titolo\')',
    '![Schema](https://prod-files-secure.s3.us-west-2.amazonaws.com/a.png "Titolo")',
    '## Aggiornamenti e fonti ##\nTesto.',
  ]) {
    assert.deepEqual(publicText(`# Cosa cambia\nPrima.\n\n${raw}`, 'T', section),
      { body: '', images: [], held: 'uses a format the site does not know' }, raw);
  }
  assert.match(publicText('## Note interne\n~~~\n# Cosa cambia\nTesto privato.', 'T', section).held, /format/);
});

test('il segno di minore nelle versioni viene reso come testo', () => {
  const { body, held } = publicText('# Cosa cambia\nVersioni < 4.1, <4.2 e <=5. A parte \\<b>.', 'T', section);
  assert.equal(held, null);
  assert.equal(body, '<h2>Cosa cambia</h2>\n<p>Versioni &lt; 4.1, &lt;4.2 e &lt;=5. A parte &lt;b&gt;.</p>');
});

test('paragrafi colorati ed elenchi usano solo i tag di uscita previsti', () => {
  const source = [
    '# Cosa cambia', '<p color="red">Aggiorna <b>subito</b> e usa <i>un riavvio</i>.<br>Verifica & conferma.</p>',
    '<ul>\n<li color="blue">Primo</li>\n<li><u>Secondo</u></li>\n</ul>',
    '1. Uno\n2. [Due](https://example.org/a(b))',
  ].join('\n\n');
  const { body, held } = publicText(source, 'T', section);
  assert.equal(held, null);
  assert.equal(body, [
    '<h2>Cosa cambia</h2>', '<p>Aggiorna <b>subito</b> e usa <i>un riavvio</i>.<br>Verifica &amp; conferma.</p>',
    '<ul><li>Primo</li><li><u>Secondo</u></li></ul>', '<ol><li>Uno</li><li><a href="https://example.org/a(b)">Due</a></li></ol>',
  ].join('\n'));
});

test('paragrafi vuoti e divisori isolati non aggiungono contenuto', () => {
  const source = '# Cosa cambia\nPrima.\n<p />\n<p color="red" />\n\n---\n\n<p> </p>\n\n## Altro\nPrivato.';
  assert.equal(publicText(source, 'T', section).body, '<h2>Cosa cambia</h2>\n<p>Prima.</p>');
  const empty = '## Aggiornamenti e fonti\n### 2026-12-10\nEsito: y';
  assert.deepEqual(publicText(empty, 'T', section), { body: '', images: [], held: 'has no public section' });
  assert.equal(publicText(`${empty}\n## Cosa cambia\nTesto.`, 'T', section).body, '<h2>Cosa cambia</h2>\n<p>Testo.</p>');
  assert.equal(publicText('## Aggiornamenti e fonti\n### Bollettini e documentazione\n#### 2026-12-10\nTesto.', 'T', section).body,
    '<h2>Aggiornamenti e fonti</h2>\n<h3>Bollettini e documentazione</h3>\n<h3>2026-12-10</h3>\n<p>Testo.</p>');
});

test('il codice resta letterale e un recinto escluso si scarta per intero', () => {
  const code = ['````bash', '# aggiorna', '', 'a < b', '[k]: 1', '<iframe src="x">', '```', '````'].join('\n');
  const source = [
    '## Cosa cambia', code, 'Poi usa `<iframe>` e ``un ` letterale``.',
    '```txt\nEsito: scarta il recinto\n\n# Cosa cambia\nPrivato.\n```',
    '## Aggiornamenti e fonti', 'Ultimo testo.',
  ].join('\n\n');
  assert.equal(publicText(source, 'T', section).body, [
    '<h2>Cosa cambia</h2>',
    '<pre><code># aggiorna&#10;&#10;a &lt; b&#10;[k]: 1&#10;&lt;iframe src=&quot;x&quot;&gt;&#10;```</code></pre>',
    '<p>Poi usa <code>&lt;iframe&gt;</code> e <code>un ` letterale</code>.</p>',
    '<h2>Aggiornamenti e fonti</h2>', '<p>Ultimo testo.</p>',
  ].join('\n'));
  assert.match(publicText('# Cosa cambia\n\n```txt\nBruscia\n```', 'T', section).held, /private/);
});

test('il codice rientrato non inghiotte la sezione successiva e i blocchi aperti fermano la voce', () => {
  const before = '# Cosa cambia\nUno.\n## Controllo difensivo';
  const after = '## Aggiornamenti e fonti\nDue.';
  for (const indent of ['   ', '\t']) {
    const code = ['```sh', 'kill <pid>', '```'].map((line) => indent + line).join('\n');
    assert.equal(publicText(`${before}\n- Voce\n${code}\n${after}`, 'T', section).body,
      '<h2>Cosa cambia</h2>\n<p>Uno.</p>\n<h2>Aggiornamenti e fonti</h2>\n<p>Due.</p>');
    assert.equal(publicText(`# Cosa cambia\n${code}`, 'T', section).body,
      '<h2>Cosa cambia</h2>\n<pre><code>kill &lt;pid&gt;</code></pre>');
  }
  for (const raw of ['<toggle>Testo interno.', '<!-- commento aperto', '```txt', '   ~~~txt']) {
    assert.deepEqual(publicText(`${before}\n${raw}\n${after}`, 'T', section),
      { body: '', images: [], held: 'uses a format the site does not know' }, raw);
  }
});

test('il testo non porta codice attivo', () => {
  for (const raw of [
    '<script>esempio</script>', '<img src=x onerror=esempio>', '<b onclick="x()">t</b>',
    '`\n<script>esempio</script>\n`', '`\n- <img src=x onerror=esempio>`',
    '`\n## Note interne\nPrivato`', 'C:\\\\`codice` <img src=x onerror=esempio> `altro`',
    '1. a\n   ```txt\n<img src=x onerror=esempio>\n   ```',
    '[a](javascript:esempio)', '[b]( javascript:esempio)', '[d](\njavascript:esempio)',
    '[e](<javascript:esempio>)', '[f](&#106;avascript:esempio)', '[c]: https://example.com',
  ]) {
    assert.deepEqual(publicText(`# Cosa cambia\n\n${raw}`, 'T', section),
      { body: '', images: [], held: 'uses a format the site does not know' }, raw);
  }
  const literal = 'Versioni 8.* e 9.*; anche 10.*. <code>\\\\10.0.0.1\\share</code> <code>C:\\.ssh</code> <code>^\\d+\\.\\d+$</code> `C:\\.ssh` e \\<b>.';
  assert.equal(publicText(`# Cosa cambia\n${literal}`, 'T', section).body,
    '<h2>Cosa cambia</h2>\n<p>Versioni 8.* e 9.*; anche 10.*. <code>\\\\10.0.0.1\\share</code> <code>C:\\.ssh</code> <code>^\\d+\\.\\d+$</code> <code>C:\\.ssh</code> e &lt;b&gt;.</p>');
});

const imageHost = 'https://prod-files-secure.s3.us-west-2.amazonaws.com';
const texts = {
  p1: [
    '# Cosa cambia', 'Testo.',
    '![Fonte: [BC](https://bc.example/x)](' + imageHost + '/a.png?X-Amz-Signature=1)',
    '<image source="' + imageHost + '/a.png?X-Amz-Signature=2">Figura [1] & "C:\\.ssh"</image>',
    '![Figura [2]](<https://file.notion.so/a.png?signature=3>)',
    '## Aggiornamenti e fonti', '### 2026-12-16',
    '![Non disponibile](' + imageHost + '/missing.png)',
  ].join('\n\n'),
  p2: '# Cosa cambia\nIl Pixel di Brus.',
  p3: '# Cosa cambia\nTesto.',
  p4: '# Cosa cambia\n![Fig](https://tracker.example/a.png "t")',
  p5: '# Cosa cambia\n![Figura \\[4\\]](https://bucket-altrui.s3.amazonaws.com/a.png)',
  p6: '# Cosa cambia\n!<span></span>[Hotlink](https://tracker.example/a.png)',
  p7: '# Cosa cambia\n![Non disponibile](' + imageHost + '/missing.png)',
  p8: '# Cosa cambia\nTesto lungo.',
  p9: '# Cosa cambia\nTesto.',
};
const fake = `
const page = (id, title, name, summary = '') => ({ id, properties: { 'Non pubblicare': { checkbox: process.env.STOPPED === id }, Titolo: { title: [{ plain_text: title }] }, 'Data notizia': { date: { start: '2026-12-16' } }, 'ID notizia': { rich_text: [{ plain_text: name }] }, Riassunto: { rich_text: summary ? [{ plain_text: summary }] : [] } } });
const releaseWithTwoSources = (entry) => ({ ...entry, properties: { ...entry.properties,
  'Seconda fonte': { url: 'https://second.example/advisory' }, Versione: { rich_text: [{ plain_text: 'v2.1.0' }] }, Temi: { multi_select: [{ name: 'note-di-rilascio' }] } } });
const assertFilter = (filter) => {
  const expected = { and: [{ property: 'Pubblica', checkbox: { equals: true } }, { or: [
    { property: 'Stato', status: { equals: 'Pronto' } },
    { property: 'Stato', status: { equals: 'Pubblicato' } },
  ] }] };
  if (JSON.stringify(filter) !== JSON.stringify(expected)) throw new Error('filtro Playbooks sbagliato');
};
const imageHost = ${JSON.stringify(imageHost)};
const texts = ${JSON.stringify(texts)};
globalThis.fetch = async (url, options = {}) => {
  if (url.startsWith(imageHost + '/a.png') || url.startsWith('https://file.notion.so/') ||
      url.startsWith('https://bucket-altrui.s3.amazonaws.com/')) {
    if (options.redirect !== 'error') throw new Error('redirezione ammessa');
    return new Response('PNG', { headers: { 'content-type': 'image/png' } });
  }
  if (url === imageHost + '/missing.png') return new Response('', { status: 404 });
  if (process.env.BROKEN) return new Response('', { status: 401 });
  const { pathname, searchParams } = new URL(url);
  if (pathname.endsWith('/query')) {
    // Come Notion dalla versione 2026-12-01: senza filter_properties arriva solo il titolo.
    const asked = [...searchParams.getAll('filter_properties'), ...(searchParams.has('filter_properties') ? [] : ['Titolo'])];
    const only = (page) => ({ ...page, properties: Object.fromEntries(Object.entries(page.properties).filter(([name]) => asked.includes(name))) });
    const body = JSON.parse(options.body);
    if (pathname.includes('42f5e074-380f-830d')) {
      assertFilter(body.filter);
      if (process.env.PENDING === 'playbooks') return new Response('', { status: 404 });
      // Il fake restituisce anche righe che l'API dovrebbe scartare:
      // l'importatore deve controllarle di nuovo, senza leggerne il corpo.
      const candidate = (id, patch = {}) => ({ id, properties: {
        Pubblica: { checkbox: true }, Stato: { status: { name: 'Pronto' } },
        Titolo: { title: [{ plain_text: 'Playbook ' + id }] }, 'Data originale': { date: { start: '2026-12-27' } },
        'URL originale': { url: 'https://addyo.substack.com/p/' + id }, Autori: { rich_text: [{ plain_text: 'Addy Osmani' }] },
        Fonte: { select: { name: 'Elevate' } }, Temi: { multi_select: [{ name: 'verifica e test' }, { name: 'agenti' }] },
        Riassunto: { rich_text: [{ plain_text: 'Riassunto indipendente.' }] }, ...patch,
      }});
      const invalid = [
        candidate('pbfalse', { Pubblica: { checkbox: false } }),
        candidate('pbabsent', { Pubblica: undefined }),
        candidate('pbstring', { Pubblica: { checkbox: 'true' } }),
        candidate('pbproposed', { Stato: { status: { name: 'Da valutare' } } }),
        candidate('pbapproved', { Stato: { status: { name: 'Approvato' } } }),
        candidate('pbmissingstatus', { Stato: undefined }),
        candidate('pbwrongtype', { Stato: { select: { name: 'Pronto' } } }),
        candidate('pbnoauthor', { Autori: { rich_text: [] } }),
        candidate('pbwrongauthor', { Autori: { rich_text: [{ plain_text: 'Altro' }] } }),
        candidate('pbdate', { 'Data originale': { date: { start: '2026-02-31' } } }),
        candidate('pbmissingdate', { 'Data originale': undefined }),
        candidate('pbmissingtitle', { Titolo: { title: [] } }),
        candidate('pbmissingsummary', { Riassunto: { rich_text: [] } }),
        candidate('pbprivatesummary', { Riassunto: { rich_text: [{ plain_text: 'Riservato per Brus.' }] } }),
        candidate('pbwrongpublisher', { Fonte: { select: { name: 'Altro' } } }),
        candidate('pbwrongtag', { Temi: { multi_select: [{ name: 'Riservato' }] } }),
        candidate('pbnotag', { Temi: { multi_select: [] } }),
        ...['http://addyo.substack.com/p/x', 'https://addyo.substack.com.evil.example/p/x', 'https://sub.addyo.substack.com/p/x',
          'https://addyo.substack.com/p/x?secret=private', 'https://addyo.substack.com/p/x#y', 'https://addyo.substack.com/archive',
          'https://app.notion.com/p/private', 'https://user@addyo.substack.com/p/x', 'https://addyo.substack.com:443/p/x',
          'https://addyo.substack.com/p/%78', 'https://addyo.substack.com/p/../x'].map((url, i) => candidate('pburl' + i, { 'URL originale': { url } })),
      ].map((page) => ({ ...page, properties: Object.fromEntries(Object.entries(page.properties).filter(([, value]) => value !== undefined)) }));
      return Response.json({ results: [
        candidate('pbready'), candidate('pbpublished', { Stato: { status: { name: 'Pubblicato' } } }),
        candidate('pbduplicate', { 'URL originale': { url: 'https://addyo.substack.com/p/pbready' } }),
        ...invalid,
        candidate('pbprivateroot'), candidate('pbnoheading'), candidate('pbunknownlink'),
        candidate('pbcopiedimage'), candidate('pbsourceonly'),
      ].map(only), has_more: false });
    }
    if (pathname.includes('99999999-9999')) {
      // La raccolta unica: tre fornitori insieme, distinti da un campo.
      const [open, own] = body.filter.and;
      if (open.property !== 'Non pubblicare' || open.checkbox.equals !== false || own.property !== 'Fornitore') throw new Error('filtro sbagliato');
      const sources = { Anthropic: 'https://www.anthropic.com/news/', OpenAI: 'https://openai.com/index/', Google: 'https://blog.google/technology/ai/' };
      const shared = (id, name, address = '') => ({ id, properties: {
        'Non pubblicare': { checkbox: false }, Fornitore: { select: { name } }, 'Indirizzo stabile': { rich_text: address ? [{ plain_text: address }] : [] },
        Titolo: { title: [{ plain_text: 'Voce ' + id }] }, 'Data pubblicazione': { date: { start: '2026-12-26' } },
        'Fonte ufficiale': { url: sources[name] + id }, Riassunto: { rich_text: [{ plain_text: 'Due frasi. Esempio.' }] },
      }});
      const all = [
        shared('anthropic1', 'Anthropic', 'a'.repeat(24)), shared('anthropic2', 'Anthropic'),
        shared('anthropic3', 'Anthropic', '../fuori'), shared('anthropic4', 'Anthropic', 'a'.repeat(24)),
        shared('openai1', 'OpenAI', 'b'.repeat(24)), shared('google1', 'Google', 'c'.repeat(24)),
      ];
      return Response.json({ results: all.filter((page) => process.env.MIXED || page.properties.Fornitore.select.name === own.select.equals).map(only), has_more: false });
    }
    if (pathname.includes('cc35e074-380f-8383')) {
      const [open, own] = body.filter.and;
      if (open.property !== 'Non pubblicare' || open.checkbox.equals !== false || own.property !== 'Fornitore') throw new Error('filtro sbagliato');
      const name = own.select.equals;
      const company = name.toLowerCase();
      if (process.env.PENDING === company) return new Response('', { status: 404 });
      if (process.env.BROKEN_AI === company) return new Response('', { status: 401 });
      const addr = { anthropic: 'https://www.anthropic.com/news/test', openai: 'https://openai.com/index/test', google: 'https://blog.google/technology/ai/test' }[company];
      const ai = (id, source, stopped = false) => ({ id, properties: {
        'Non pubblicare': { checkbox: stopped }, Fornitore: { select: { name } },
        Titolo: { title: [{ plain_text: 'Test ' + company }] },
        'Data pubblicazione': { date: company === 'google' ? null : { start: '2026-12-26' } },
        'Rilevata': { created_time: '2026-12-27T09:00:00Z' },
        'Fonte ufficiale': { url: source }, Riassunto: { rich_text: [{ plain_text: 'Due frasi. Esempio.' }] },
      }});
      return Response.json({ results: [only(ai(company+'1', addr)), only(ai(company+'2', 'https://unofficial.example/blog')), only(ai(company+'3', 'https://app.notion.com/p/private'))], has_more: false });
    }
    if (!pathname.includes('5255e074-380f-82f7') || body.filter.property !== 'Non pubblicare' || body.filter.checkbox.equals !== false) throw new Error('filtro sbagliato');
    const later = [
      page('p2', 'Due', 'CVE-2'), page('p3', 'Tre', 'pixel-brus-1'),
      page('p4', 'Quattro', 'CVE-4'), page('p5', 'Cinque', 'CVE-5'), page('p6', 'Sei', 'CVE-6'),
      page('p7', 'Sette', 'CVE-7'),
      releaseWithTwoSources(page('p8', 'Otto', 'CVE-8', 'Due frasi\\nscritte a mano.')), page('p9', 'Nove', 'CVE-9', 'Riguarda Brus.'),
    ];
    return Response.json(body.start_cursor
      ? { results: later.map(only), has_more: false }
      : { results: [only(page('p1', 'Uno: "prova"', 'CVE-2026-1'))], has_more: true, next_cursor: 'c' });
  }
  const id = url.match(/pages\\/(\\w+)\\//)[1];
  if (id.startsWith('pb')) {
    if (!['pbready', 'pbpublished', 'pbprivateroot', 'pbnoheading', 'pbunknownlink', 'pbcopiedimage', 'pbsourceonly'].includes(id)) throw new Error('letta bozza non autorizzata ' + id);
    const canonical = 'https://addyo.substack.com/p/' + id;
    const bodies = {
      pbprivateroot: '# Playbook operativo\\n## Obiettivo\\nContesto privato per Brus.',
      pbnoheading: '# Motivo della proposta\\n## Obiettivo\\nNon pubblico.',
      pbunknownlink: '# Playbook operativo\\n## Obiettivo\\n[Non ammesso](https://unknown.example/x)',
      pbsourceonly: '# Playbook operativo\\n## Fonti e documentazione\\nLettura di riferimento: [Fonte originale](https://addyo.substack.com/p/pbsourceonly)',
      pbcopiedimage: '# Playbook operativo\\n## Obiettivo\\n![Illustrazione](https://files.notion-static.com/a.png)',
    };
    return Response.json({ markdown: bodies[id] ?? [
      '# Motivazione privata', 'Non divulgare il progetto segreto di Brus.', '## Obiettivo', 'Riservato prima.',
      '# Playbook operativo', '## Obiettivo', 'Metodo originale e indipendente.',
      '## Procedura', 'Apri un ambiente di prova.', '\\x60\\x60\\x60text\\nPiano → Test\\n<iframe src="x">\\n\\x60\\x60\\x60',
      '## Note interne', 'Riservato dentro.', '### Obiettivo', 'Non divulgare il sottotitolo.',
      '## Fonti e documentazione', '[Fonte originale](' + canonical + ')',
      '# Decisioni private', '## Procedura', 'Riservato dopo.',
    ].join('\\n\\n'), truncated: false });
  }
  return Response.json({ markdown: texts[id] ?? '# Cosa cambia\\nPubblico.\\n## Implicazioni pratiche\\nDettagli.\\n## Note interne\\nNon pubblicare il contesto.\\n## Fonti e documentazione\\nFonti.', truncated: false });
};`;

async function site() {
  const cwd = await mkdtemp(join(tmpdir(), 'notizie-'));
  await mkdir(join(cwd, 'src/data'), { recursive: true });
  await cp('src/data/notion.json', join(cwd, 'src/data/notion.json'));
  await writeFile(join(cwd, 'fake.mjs'), fake);
  const run = (env) => promisify(execFile)(process.execPath, ['--import', './fake.mjs', resolve('scripts/notion.mjs')], { cwd, env: { ...process.env, NOTION_TOKEN: 'finto', ...env } });
  return { cwd, run };
}

test('lo script scrive i post e ferma quelli privati senza dirne il testo', async () => {
  const { cwd, run } = await site();
  const { stdout } = await run();
  const folder = join(cwd, 'src/content/posts/cyber-news');
  assert.deepEqual(await readdir(folder), ['cve-2026-1.md', 'cve-8.md']);
  assert.match(await readFile(join(folder, 'cve-8.md'), 'utf8'), /^summary: "Due frasi scritte a mano\."$/m);
  assert.match(stdout, /page p9 names a private term/);
  assert.equal(await readFile(join(folder, 'cve-2026-1.md'), 'utf8'), [
    '---\ntitle: "Uno: \\"prova\\""\nsummary: "Testo."\ndate: 2026-12-16\nlang: it\nfamily: falle\n---\n', '<h2>Cosa cambia</h2>', '<p>Testo.</p>',
    '<img src="/notion/cyber-news-cve-2026-1-1.png" alt="Fonte: BC" loading="lazy">',
    '<img src="/notion/cyber-news-cve-2026-1-2.png" alt="Figura [1] &amp; &quot;C:\\.ssh&quot;" loading="lazy">',
    '<img src="/notion/cyber-news-cve-2026-1-3.png" alt="Figura [2]" loading="lazy">', '',
  ].join('\n'));
  await access(join(cwd, 'public/notion/cyber-news-cve-2026-1-1.png'));
  assert.deepEqual((await readdir(join(cwd, 'public/notion'))).sort(), [
    'cyber-news-cve-2026-1-1.png', 'cyber-news-cve-2026-1-2.png', 'cyber-news-cve-2026-1-3.png',
  ]);
  assert.match(stdout, /page p2 names a private term/);
  assert.match(stdout, /page p3 names a private term/);
  for (const id of ['p4', 'p5', 'p6']) {
    assert.match(stdout, new RegExp(`page ${id} uses a format the site does not know`));
  }
  assert.match(stdout, /page p1 has an image that could not be copied/);
  assert.match(stdout, /page p7 has no public section/);
  assert.doesNotMatch(stdout, /Pixel|Riguarda|Due|Tre|Quattro|Cinque|Sei|pixel-brus-1|Signature|tracker\.example/);
});

test('se Notion non risponde lo script fallisce, così il sito non si pubblica', async () => {
  const { run } = await site();
  await assert.rejects(run({ BROKEN: '1' }));
});

test('se arriva una voce con la spunta lo script fallisce, così non esce', async () => {
  const { run } = await site();
  await assert.rejects(run({ STOPPED: 'p1' }), /not confirmed/);
});

test('senza riassunto valgono le prime frasi intere del primo paragrafo', () => {
  const brief = (text) => firstSentences([{ level: 1, html: '<h2>Cosa cambia</h2>' }, { html: `<p>${text}</p>` }]);
  assert.equal(brief('La <b>4.1</b> corregge &lt;b&gt;. Chi la usa aggiorni.'), 'La 4.1 corregge <b>. Chi la usa aggiorni.');
  assert.equal(brief(`Prima frase. ${'Parola '.repeat(40)}fine.`), 'Prima frase.');
  const long = brief('parola '.repeat(60));
  assert.ok(long.length <= 241 && long.endsWith('parola…'), long);
  assert.equal(firstSentences([{ html: '<ul><li>Voce</li></ul>' }]), '');
});

test('il riassunto automatico rispetta il primo blocco di testo e la sua sezione', () => {
  const picture = '![Figura](https://files.notion-static.com/figura.png)';
  const intro = 'La 4.1 corregge il difetto.';
  const later = 'Il bollettino elenca le versioni.';
  const cases = [
    [intro, intro],
    [`${picture}\n\n${intro}`, intro],
    [`- Aggiornare subito.\n\n${intro}`, ''],
    [`1. Aggiornare subito.\n\n## Aggiornamenti e fonti\n${later}`, ''],
    [`<ul><li>Aggiornare subito.</li></ul>\n\n${intro}`, ''],
    [`\`\`\`txt\nAggiornare subito.\n\`\`\`\n\n${intro}`, ''],
    [`${picture}\n\n## Aggiornamenti e fonti\n${later}`, ''],
  ];
  for (const [source, expected] of cases) {
    const { blocks, held } = publicText(`# Cosa cambia\n${source}`, 'Un titolo', section);
    assert.equal(held, null, source);
    assert.equal(firstSentences(blocks), expected, source);
  }
});

test('Magi importa tre fonti ufficiali e non pubblica le altre, con date e ID stabili', async () => {
  const { cwd, run } = await site();
  const { stdout } = await run();
  for (const [provider, address] of [
    ['anthropic', 'https://www.anthropic.com/news/test'],
    ['openai', 'https://openai.com/index/test'],
    ['google', 'https://blog.google/technology/ai/test'],
  ]) {
    const folder = join(cwd, 'src/content/posts/magi-' + provider);
    const files = await readdir(folder);
    assert.equal(files.length, 1);
    assert.match(files[0], /^[a-f0-9]{24}\.md$/);
    const content = await readFile(join(folder, files[0]), 'utf8');
    assert.ok(content.includes(address));
    assert.match(content, new RegExp('date: 2026-12-' + (provider === 'google' ? '27' : '26')));
    assert.match(content, /Implicazioni pratiche/);
    assert.doesNotMatch(content, /Non pubblicare il contesto|unofficial\.example|app\.notion\.com/);
    assert.match(stdout, new RegExp('magi-' + provider + ': 1 published'));
  }
});

test('una raccolta sola per tre fornitori: ognuno nella sua sezione, con l’indirizzo che aveva', async () => {
  const { cwd, run } = await site();
  const configPath = join(cwd, 'src/data/notion.json');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  for (const section of config.sections.filter(({ provider }) => provider)) {
    section.dataSource = '99999999-9999-4999-8999-999999999999';
    section.only = { property: 'Fornitore', value: section.provider.name };
    section.properties.address = 'Indirizzo stabile';
  }
  await writeFile(configPath, JSON.stringify(config));
  const { stdout } = await run();
  const files = (slug) => readdir(join(cwd, 'src/content/posts', slug));
  const fresh = createHash('sha256').update('anthropic2').digest('hex').slice(0, 24);
  assert.deepEqual((await files('magi-anthropic')).sort(), [`${'a'.repeat(24)}.md`, `${fresh}.md`].sort());
  assert.deepEqual(await files('magi-openai'), [`${'b'.repeat(24)}.md`]);
  assert.deepEqual(await files('magi-google'), [`${'c'.repeat(24)}.md`]);
  assert.match(stdout, /page anthropic3 has an invalid stable address, not published/);
  assert.match(stdout, /page anthropic4 lacks a title, a date or its own ID, not published/);
  assert.doesNotMatch(stdout, /fuori/);
  await assert.rejects(run({ MIXED: '1' }), /not confirmed as public/);
});

test('seconda fonte, versione ed etichetta dei rilasci arrivano nel post', async () => {
  const { cwd, run } = await site();
  await run();
  const content = await readFile(join(cwd, 'src/content/posts/cyber-news/cve-8.md'), 'utf8');
  assert.match(content, /^secondSourceUrl: "https:\/\/second\.example\/advisory"$/m);
  assert.match(content, /^release: true$/m);
  assert.match(content, /^version: "2\.1\.0"$/m);
});

test('solo una nuova raccolta in attivazione può non essere ancora connessa', async () => {
  const { cwd, run } = await site();
  await assert.rejects(run({ PENDING: 'google' }), /Notion answered 404/);
  const configPath = join(cwd, 'src/data/notion.json');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  config.sections.find(({ slug }) => slug === 'magi-google').onboarding = true;
  await writeFile(configPath, JSON.stringify(config));
  const { stdout } = await run({ PENDING: 'google' });
  assert.match(stdout, /magi-google: Notion connection not yet granted/);
  assert.deepEqual(await readdir(join(cwd, 'src/content/posts/magi-google')), []);
  assert.match(stdout, /cyber-news: 2 published/);
  await assert.rejects(run({ BROKEN_AI: 'anthropic' }), /Notion answered 401/);
});

test('la famiglia di una notizia viene dai suoi temi', () => {
  assert.equal(familyOf(['linux', 'post-quantum'], section.families), 'chiavi');
  assert.equal(familyOf(['divulgazione-dati'], section.families), 'dati');
  assert.equal(familyOf(['docker'], section.families), 'falle');
  assert.equal(familyOf([], section.families), 'falle');
  assert.equal(familyOf(['docker']), undefined);
});

const guide = JSON.parse(await readFile('src/data/notion.json', 'utf8')).sections.find(({ kind }) => kind === 'guide');
test('Playbooks pubblica una sola radice H1 e solo rubriche H2 ammesse', () => {
  const root = '# Playbook operativo\n## Obiettivo\nTesto pubblico.\n## Note interne\nSegreto.\n## Procedura\nAncora pubblico.';
  const source = '# Privato\n## Obiettivo\nFuori.\n' + root + '\n# Privato\n## Obiettivo\nFuori.';
  const result = publicText(source, 'T', guide, 'https://addyo.substack.com/p/x');
  assert.equal(result.held, null);
  assert.equal(result.body, '<h2>Playbook operativo</h2>\n<h3>Obiettivo</h3>\n<p>Testo pubblico.</p>\n<h3>Procedura</h3>\n<p>Ancora pubblico.</p>');
  assert.match(publicText(root + '\n# Playbook operativo\nTesto.', 'T', guide).held, /format/);
  assert.match(publicText('## Obiettivo\nTesto.', 'T', guide).held, /no public/);
});

test('Playbooks non pubblica una scheda senza contenuto operativo', () => {
  const id = 'https://addyo.substack.com/p/x';
  const root = '# Playbook operativo\n';
  for (const body of [
    '', '## Obiettivo\n## Procedura',
    '## Fonti e documentazione\nLettura originale: [Fonte](' + id + ')',
    '## Obiettivo\n[Fonte](' + id + ')',
    '## Procedura\n' + id,
  ]) {
    assert.match(publicText(root + body, 'T', guide, id).held, /no (public section|operational content)/);
  }
  assert.equal(publicText(root + '## Procedura\nVerifica il risultato.', 'T', guide, id).held, null);
});

test('Playbooks richiede approvazione positiva e stato pronto/pubblicato, metadati e fonte originale', async () => {
  const { cwd, run } = await site();
  const { stdout } = await run();
  const folder = join(cwd, 'src/content/posts/playbooks');
  const files = await readdir(folder);
  assert.equal(files.length, 2);
  assert.match(stdout, /playbooks: 2 published/);
  for (const file of files) {
    assert.match(file, /^[a-f0-9]{24}\.md$/);
    const content = await readFile(join(folder, file), 'utf8');
    assert.match(content, /^kind: guide$/m);
    assert.match(content, /^title: "Playbook pb(ready|published)"$/m);
    assert.match(content, /^author: "Addy Osmani"$/m);
    assert.match(content, /^publisher: "Elevate"$/m);
    assert.match(content, /^tags: \["verifica e test","agenti"\]$/m);
    assert.match(content, /^sourceUrl: "https:\/\/addyo\.substack\.com\/p\/pb(ready|published)"$/m);
    assert.match(content, /^date: 2026-12-27$/m);
    assert.match(content, /^summary: "Riassunto indipendente\."$/m);
    assert.match(content, /<h2>Playbook operativo<\/h2>/);
    assert.match(content, /Metodo originale e indipendente/);
    assert.match(content, /<pre><code>Piano → Test&#10;&lt;iframe src=&quot;x&quot;&gt;<\/code><\/pre>/);
    assert.match(content, /<a href="https:\/\/addyo\.substack\.com\/p\/pb(ready|published)">Fonte originale<\/a>/);
    assert.doesNotMatch(content, /Riservato|Non divulgare|Brus|<iframe|unknown\.example|<img/);
  }
  assert.doesNotMatch(stdout, /Riservato|Non divulgare|unknown\.example|Riassunto indipendente/);
  await assert.rejects(run({ PENDING: 'playbooks' }), /Notion answered 404/);
});
