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
    'https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md',
  ]) assert.equal(isRelease(url), true, url);
  for (const url of ['https://openai.com/index/a-story/', 'https://www.anthropic.com/research/tools', 'https://example.com/press-releases-are-not', 'https://www.ftc.gov/news-events/news/press-releases/2026/12/example', 'https://example.com/news-releases/data-breach', '', undefined]) {
    assert.equal(isRelease(url), false, String(url));
  }
});

test('il numero di un rilascio viene solo dal tag nell’indirizzo', () => {
  for (const [url, number] of [
    ['https://github.com/openai/codex/releases/tag/rust-v0.180.0', '0.180.0'],
    ['https://github.com/anthropics/claude-code/releases/tag/v2.1.358', '2.1.358'],
    ['https://github.com/a/b/releases/tag/v1.0.0-beta.2', '1.0.0-beta.2'],
    ['https://github.com/a/b/releases/tag/%40scope%2Fpkg%401.2.3', '1.2.3'],
    ['https://github.com/a/b/releases/tag/0.1.0a4', '0.1.0a4'],
    ['https://github.com/a/b/releases/tag/v1.2.3.post1', '1.2.3.post1'],
    ['https://github.com/googleapis/google-cloud-go/releases/tag/storage/v1.43.0', '1.43.0'],
    ['https://github.com/a/b/releases/tag/v1.2.3/', '1.2.3'],
    ['https://github.com/k3s-io/k3s/releases/tag/v1.30.5%2Bk3s1', '1.30.5'],
    ['https://github.com/a/b/releases/tag/v3', ''],
    ['https://github.com/a/b/releases/tag/v1%', ''],
    ['https://antigravity.google/releases', ''],
    ['https://openai.com/index/a-story/', ''],
    [undefined, ''],
  ]) assert.equal(releaseNumber(url), number, String(url));
});

test('la categoria è la famiglia della notizia, altrimenti la sua sezione, altrimenti la prima', () => {
  const families = [{ key: 'falle' }, { key: 'dati' }];
  const members = [{ key: 'magi-openai' }, { key: 'magi-google' }];
  assert.equal(kindOf({ slug: 'magi-openai' }, undefined, members), 'magi-openai');
  assert.equal(kindOf({ slug: 'magi-google' }, undefined, members), 'magi-google');
  assert.equal(kindOf({ slug: 'cyber-news' }, 'dati', families), 'dati');
  assert.equal(kindOf({ slug: 'cyber-news' }, undefined, families), 'falle');
});

test('releaseMark: la versione di Notion vince su quella dell\'indirizzo', async () => {
  const { releaseMark, hostOf } = await import('../src/lib/sources.mjs');
  const tag = 'https://github.com/o/r/releases/tag/v1.2.3';
  assert.equal(releaseMark({}, tag), '1.2.3');
  assert.equal(releaseMark({ version: '2.0.0' }, tag), '2.0.0');
  assert.equal(releaseMark({ release: true }, 'https://example.com/post'), '◆');
  assert.equal(releaseMark({ version: '2.0.0' }, 'https://example.com/post'), '');
  assert.equal(hostOf('https://www.example.com/a'), 'example.com');
});

test('citedSources conta la seconda fonte una volta per notizia', () => {
  const posts = [{ data: { secondSourceUrl: 'https://two.example/b' }, body: '<a href="https://one.example/a">a</a> <a href="https://two.example/b">b</a>' }];
  assert.deepEqual(citedSources(posts).map(({ domain, count }) => [domain, count]), [['one.example', 1], ['two.example', 1]]);
});
