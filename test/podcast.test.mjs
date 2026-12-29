import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { validatePodcasts, formatTime, seekTo, playbackRate } from '../src/lib/podcasts.mjs';

const file = (name) => readFile(new URL('../' + name, import.meta.url), 'utf8');
const fixture = {id:'sample-test',title:'Test title',sourceTitle:'Source',author:'Author',sourceUrl:'https://example.org/article',date:'2026-12-29',duration:120,summary:'Test summary',audioUrl:'/podcast/audio/sample-test.mp3',approved:true,releasedAt:'2026-12-29T10:00:00Z'};

test('Podcast is localized alongside the other branches and available for every language', async () => {
  const names = await readdir(new URL('../src/i18n/', import.meta.url));
  assert.equal(names.filter(n => n.endsWith('.json')).length, 14);
  for (const name of names.filter(n => n.endsWith('.json'))) {
    const copy = JSON.parse(await file('src/i18n/' + name));
    for (const key of ['podcast','podcastAbout','podcastPlay','podcastPause','podcastSeek','podcastError','podcastPublished','podcastEmpty','podcastSource','podcastDownload','podcastSpeed','podcastBack','podcastForward','podcastChapters']) assert.ok(copy[key]?.trim(), name + ': ' + key);
  }
  assert.match(await file('src/pages/[...lang]/podcast.astro'), /everyLanguage\.map/);
  const shell = await file('src/components/Shell.astro');
  assert.match(shell, /sub === podcast/);
  assert.match(shell, /class="branch single podcast"/);
  assert.match(await file('src/lib/page.ts'), /li a, \.branch\.single/);
  assert.match(await file('src/lib/keys.ts'), /\.menu li a, \.menu \.branch\.single/);
});

test('single public player has disabled empty state and no private access', async () => {
  const component = await file('src/components/Podcast.astro');
  assert.match(component, /episodes = validatePodcasts\(raw\)/);
  assert.match(component, /episodes\.map/);
  assert.match(component, /<audio data-audio preload="metadata" hidden><\/audio>/);
  assert.match(component, /data-progress disabled/);
  assert.match(component, /data-play[^>]*disabled/);
  assert.match(component, /data-episode-details hidden=\{!first\}/);
  assert.match(component, /data-episode-download href=\{first\?\.audioUrl\} download/);
  assert.doesNotMatch(component, /Ascolta|chatgpt\.site|<(iframe|video)\b|\bfetch\(|\bpreconnect\b/);
  assert.match(component, /sub="podcast\/"/);
  const css = await file('src/styles/global.css');
  assert.match(css, /repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /grid-area: 2 \/ 1 \/ auto \/ -1/);
  assert.match(css, /\.podcast-transport button[^}]*min-height: 44px/);
  assert.match(css, /\.podcast-layout \{ display: grid; grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /@media \(min-width: 1350px\).*\.podcast-layout/);
});

test('published catalogue requires explicit approval and every required field', () => {
  assert.deepEqual(validatePodcasts([]), []);
  assert.deepEqual(validatePodcasts([fixture]), [fixture]);
  for (const approval of [undefined,false,1,'true',null]) assert.throws(() => validatePodcasts([{...fixture,approved:approval}]));
  for (const field of Object.keys(fixture)) {
    const omitted = {...fixture}; delete omitted[field];
    assert.throws(() => validatePodcasts([omitted]));
  }
  assert.throws(() => validatePodcasts([fixture,fixture]));
  assert.throws(() => validatePodcasts([{...fixture,privateNotes:'private'}]));
  assert.throws(() => validatePodcasts([{...fixture,accessToken:'secret'}]));
  assert.throws(() => validatePodcasts([{...fixture,date:'2026-02-31'}]));
  assert.throws(() => validatePodcasts([{...fixture,releasedAt:'2026-12-29'}]));
  assert.throws(() => validatePodcasts([{...fixture,duration:0}]));
});
test('rejects external audio, private storage, credentials, query tokens, unsafe paths', () => {
  for (const audioUrl of ['https://private.chatgpt.site/file.mp3','https://public.example.org/sample-test.mp3','/podcast/audio/sample-test.mp3?token=x','/podcast/audio/../sample-test.mp3','/podcast/audio/other.mp3','//example.org/sample.mp3','/podcast/audio/sample-test.wav']) {
    assert.throws(() => validatePodcasts([{...fixture,audioUrl}]));
  }
  for (const sourceUrl of ['https://private.chatgpt.site/a','https://bucket.r2.dev/a','https://secret.r2.cloudflarestorage.com/a','http://example.org/a','https://token@public.example.org/a','https://example.org/a?access_token=x','https://example.org/a#token','https://127.0.0.1/a','https://localhost/a','javascript:alert(1)']) {
    assert.throws(() => validatePodcasts([{...fixture,sourceUrl}]));
  }
});
test('chapter timing and playback controls', () => {
  assert.deepEqual(validatePodcasts([{...fixture,chapters:[{title:'Intro',start:0},{title:'End',start:60}]}])[0].chapters.map(c=>c.start),[0,60]);
  for (const chapters of [[{title:'X',start:120}],[{title:'X',start:-1}],[{title:'X',start:15},{title:'Y',start:14}],[{title:'X',start:10,private:'x'}]]) assert.throws(() => validatePodcasts([{...fixture,chapters}]));
  assert.equal(formatTime(125), '2:05');
  assert.equal(seekTo(10,120,-15),0);
  assert.equal(seekTo(110,120,15),120);
  assert.equal(seekTo(60,120,15),75);
  assert.equal(seekTo(0,NaN,15),null);
  for (const rate of [0.75,1,1.25,1.5,1.75,2]) assert.equal(playbackRate(String(rate)),rate);
  assert.equal(playbackRate('3'),null);
});
test('only allowlisted audio files are present in public podcast directory', async () => {
  const episodes = validatePodcasts(JSON.parse(await file('src/data/podcasts.json')));
  const root = new URL('../public/podcast/audio/', import.meta.url);
  let entries;
  try { entries = await readdir(root,{withFileTypes:true}); } catch (e) { if(e.code !== 'ENOENT') throw e; entries=[]; }
  const names = entries.map(e => e.name).sort();
  assert.ok(entries.every(e => e.isFile()), 'Only regular MP3 files allowed');
  assert.deepEqual(names, episodes.map(e=>e.id+'.mp3').sort());
  for (const name of names) assert.ok((await stat(new URL(name,root))).size > 0, 'Nonempty MP3 only');
});
