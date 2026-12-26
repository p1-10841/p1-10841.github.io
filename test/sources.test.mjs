import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citedSources, isRelease, releaseNumber, kindOf } from '../src/lib/sources.mjs';

const post = (body, draft = false) => ({ body, data: { draft } });
test('le fonti pubbliche si raggruppano per dominio e per organizzazione GitHub', () => {
  const sources = citedSources([
    post('<p><a href="https://www.anthropic.com/news/one?a=1&amp;b=2">One</a> <a href="https://anthropic.com/other">Same host</a></p>'),
    post('<a href="https://github.com/Anthropics/claude-code/releases">Release</a> <a href="https://github.com/openai/codex/releases">Other</a> <a href="https://anthropic.com/news/older">Older</a>'),
  ]);
  assert.deepEqual(sources.map(({ domain, count }) => ({ domain, count })), [
    { domain: 'anthropic.com', count: 2 },
    { domain: 'github.com/anthropics', count: 1 },
    { domain: 'github.com/openai', count: 1 },
  ]);
  assert.equal(sources[0].example, 'https://www.anthropic.com/news/one?a=1&b=2');
  assert.equal(sources[1].home, 'https://github.com/anthropics/');
});
test('non si contano bozze, immagini, collegamenti relativi o non HTTP, né codice letterale', () => {
  assert.deepEqual(citedSources([
    post('<a href="https://example.com/draft">Draft</a>', true),
    post('<img src="https://tracker.example/a"><a href="/posts/hello">Interno</a><a href="javascript:alert(1)">No</a><a href="https://name:secret@example.com/">No</a><pre>&lt;a href=&quot;https://private.example/&quot;&gt;No&lt;/a&gt;</pre>'),
  ]), []);
});
test('la lista si aggiorna automaticamente quando viene pubblicata una nuova fonte', () => {
  const first = [post('<a href="https://developers.openai.com/blog/a">One</a>')];
  assert.equal(citedSources(first).length, 1);
  assert.deepEqual(citedSources([post('<a href="https://openai.com/index/new">New</a>'), ...first]).map(r=>r.domain),
    ['developers.openai.com', 'openai.com']);
});

test('la notizia punta alla fonte esplicita o al primo bollettino pubblico', async () => {
  const { primarySource } = await import('../src/lib/sources.mjs');
  const body = '<h2>Cosa cambia</h2><p><a href="https://example.com/background">Contesto</a></p><h2>Bollettini e documentazione</h2><ul><li><a href="https://vendor.example/advisory?a=1&amp;b=2">Fonte</a></li></ul>';
  assert.equal(primarySource(body, 'https://official.example/news'), 'https://official.example/news');
  assert.equal(primarySource(body), 'https://vendor.example/advisory?a=1&b=2');
  assert.equal(primarySource(body, 'javascript:alert(1)'), 'https://vendor.example/advisory?a=1&b=2');
  assert.equal(primarySource('<h2>Cosa cambia</h2><a href="https://vendor.example/update">Source</a>'), 'https://vendor.example/update');
  assert.equal(primarySource('<p>No link</p>'), undefined);
});

test('si riconosce un collegamento che porta a un rilascio', () => {
  for (const url of [
    'https://github.com/openai/codex/releases/tag/rust-v0.180.0',
    'https://antigravity.google/releases',
    'https://claude.com/changelog',
    'https://help.openai.com/en/articles/9624314-model-release-notes#:~:text=Retiring',
    'https://docs.cloud.google.com/gemini-enterprise-agent-platform/release-notes',
  ]) assert.equal(isRelease(url), true, url);
  for (const url of ['https://openai.com/index/a-story/', 'https://www.anthropic.com/research/tools', 'https://example.com/press-releases-are-not', '', undefined]) {
    assert.equal(isRelease(url), false, String(url));
  }
});

test('il numero di un rilascio viene dal tag o dalla fine del titolo', () => {
  assert.equal(releaseNumber('https://github.com/openai/codex/releases/tag/rust-v0.180.0', 'Codex CLI'), '0.180.0');
  assert.equal(releaseNumber('https://github.com/anthropics/claude-code/releases/tag/v2.1.358', 'x'), '2.1.358');
  assert.equal(releaseNumber('https://antigravity.google/releases', 'Antigravity 1.4.2'), '1.4.2');
  assert.equal(releaseNumber('https://help.openai.com/en/articles/1-model-release-notes', 'Retiring GPT-5.6 Sol in Codex'), '');
  assert.equal(releaseNumber('https://openai.com/index/a-story/', 'Story 1.0'), '');
});

test('la categoria è il fornitore dove c’è, altrimenti la famiglia della notizia', () => {
  const families = [{ key: 'falle' }, { key: 'dati' }];
  assert.equal(kindOf({ slug: 'magi-openai', provider: { name: 'OpenAI' } }, undefined, []), 'magi-openai');
  assert.equal(kindOf({ slug: 'magi-google', provider: { name: 'Google' } }, undefined, families), 'magi-google');
  assert.equal(kindOf({ slug: 'cyber-news' }, 'dati', families), 'dati');
  assert.equal(kindOf({ slug: 'cyber-news' }, undefined, families), 'falle');
});
