import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const file = (name) => readFile(new URL('../' + name, import.meta.url), 'utf8');

test('Podcast is localized alongside the other branches and available for every language', async () => {
  const names = await readdir(new URL('../src/i18n/', import.meta.url));
  assert.equal(names.filter(n => n.endsWith('.json')).length, 14);
  for (const name of names.filter(n => n.endsWith('.json'))) {
    const copy = JSON.parse(await file('src/i18n/' + name));
    for (const key of ['podcast', 'podcastAbout', 'podcastAccess', 'podcastOpen']) assert.ok(copy[key]?.trim(), name + ': ' + key);
  }
  assert.match(await file('src/pages/[...lang]/podcast.astro'), /everyLanguage\.map/);
  const shell = await file('src/components/Shell.astro');
  assert.match(shell, /sub === podcast/);
  assert.match(shell, /class="branch single podcast"/);
  assert.match(await file('src/lib/page.ts'), /li a, \.branch\.single/);
  assert.match(await file('src/lib/keys.ts'), /\.menu li a, \.menu \.branch\.single/);
});

test('public Podcast entry is a normal navigation link, not an embedded library', async () => {
  const component = await file('src/components/Podcast.astro');
  assert.match(component, /href=\{player\} rel="noreferrer" referrerpolicy="no-referrer"/);
  assert.doesNotMatch(component, /<(iframe|audio|video|script)\b|\bfetch\(|\bpreconnect\b/);
  assert.match(component, /sub="podcast\/"/);
  const css = await file('src/styles/global.css');
  assert.match(css, /repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /grid-area: 2 \/ 1 \/ auto \/ -1/);
  assert.match(css, /\.podcast-card \.podcast-open[^}]*min-height: 44px/);
});
