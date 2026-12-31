import test from 'node:test';
import assert from 'node:assert/strict';
import { collectMetadata, fingerprint, publicationGate, requiresBuild } from '../scripts/notion-sync.mjs';

const database = '11111111-1111-4111-8111-111111111111';
const id1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const id2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const t1 = '2026-12-27T00:00:00.000Z';
const t2 = '2026-12-28T00:00:00.000Z';
const sha1 = 'a'.repeat(40);
const sha2 = 'b'.repeat(40);
const token = 'synthetic-test-secret';
const news = { slug: 'news', dataSource: database, properties: { stop: 'Non pubblicare', title: 'Titolo' } };
const playbooks = { slug: 'playbooks', dataSource: database, properties: { publish: 'Pubblica', status: 'Stato', title: 'Titolo' }, publishStates: ['Pronto', 'Pubblicato'] };
const row = (id, last_edited_time, properties) => ({ id, last_edited_time, properties });
const newsProps = { 'Non pubblicare': { checkbox: false } };
const pbProps = { Pubblica: { checkbox: true }, Stato: { status: { name: 'Pronto' } } };
const page = (results) => ({ results, has_more: false, next_cursor: null });
const collect = (section, rows) => collectMetadata([section], async () => page(rows));
const stamp = (snapshot, sha = sha1, secret = token) => fingerprint(snapshot, sha, secret);

test('news queries only rows whose stop checkbox is explicitly false', async () => {
  const snapshot = await collectMetadata([news], async (path, body) => {
    assert.match(path, /filter_properties=Non\+pubblicare$/);
    assert.deepEqual(body.filter, { property: 'Non pubblicare', checkbox: { equals: false } });
    assert.equal(body.page_size, 100);
    return page([row(id1, t1, newsProps)]);
  });
  assert.deepEqual(snapshot, [['news', [[id1, t1]]]]);
  await assert.rejects(collect(news, [row(id1, t1, {})]), /unconfirmed/);
  await assert.rejects(collect(news, [row(id1, t1, { 'Non pubblicare': { checkbox: true } })]), /unconfirmed/);
});

test('sections sharing a data source read only the rows with their own value', async () => {
  const shared = { ...news, only: { property: 'Fornitore', value: 'Anthropic' } };
  const props = (name) => ({ ...newsProps, Fornitore: { select: name && { name } } });
  const snapshot = await collectMetadata([shared], async (path, body) => {
    assert.match(path, /filter_properties=Non\+pubblicare&filter_properties=Fornitore$/);
    assert.deepEqual(body.filter, { and: [
      { property: 'Non pubblicare', checkbox: { equals: false } },
      { property: 'Fornitore', select: { equals: 'Anthropic' } },
    ] });
    return page([row(id1, t1, props('Anthropic'))]);
  });
  assert.deepEqual(snapshot, [['news', [[id1, t1]]]]);
  for (const wrong of [props('OpenAI'), props(null), newsProps, { ...props('Anthropic'), 'Non pubblicare': { checkbox: true } }]) {
    await assert.rejects(collect(shared, [row(id1, t1, wrong)]), /unconfirmed/);
  }
  for (const only of [undefined, null, {}, { property: 'Fornitore' }, { property: 'Fornitore', value: '' }, { property: '', value: 'Anthropic' }]) {
    assert.throws(() => publicationGate({ ...news, only }), /invalid section filter/);
  }
});

test('Playbooks requires both positive approval and publishable status', async () => {
  const gate = publicationGate(playbooks);
  assert.deepEqual(gate.filter, { and: [
    { property: 'Pubblica', checkbox: { equals: true } },
    { or: ['Pronto', 'Pubblicato'].map((state) => ({ property: 'Stato', status: { equals: state } })) },
  ] });
  assert.equal(gate.accepts(pbProps), true);
  assert.equal(gate.accepts({ ...pbProps, Stato: { status: { name: 'Pubblicato' } } }), true);
  for (const props of [{}, { ...pbProps, Pubblica: { checkbox: false } }, { ...pbProps, Stato: { status: { name: 'Da valutare' } } }, { Pubblica: { checkbox: true } }]) {
    assert.equal(gate.accepts(props), false);
    await assert.rejects(collect(playbooks, [row(id1, t1, props)]), /unconfirmed/);
  }
  assert.throws(() => publicationGate({ ...playbooks, publishStates: [] }), /invalid/);
  assert.throws(() => publicationGate({ ...playbooks, only: { property: 'Fornitore', value: 'Anthropic' } }), /invalid positive publication gate/);
});

test('collects and sorts all pages independent of Notion result order', async () => {
  let calls = 0;
  const snapshot = await collectMetadata([news], async (_, body) => {
    calls++;
    if (calls === 1) {
      assert.equal(body.start_cursor, undefined);
      return { results: [row(id2, t2, newsProps)], has_more: true, next_cursor: 'cursor' };
    }
    assert.equal(body.start_cursor, 'cursor');
    return page([row(id1, t1, newsProps)]);
  });
  assert.equal(calls, 2);
  assert.equal(stamp(snapshot), stamp(await collect(news, [row(id1, t1, newsProps), row(id2, t2, newsProps)])));
});

test('opaque HMAC changes for edits, additions, unpublishing, deletion, approval and code revision', async () => {
  const initial = await collect(news, [row(id1, t1, newsProps)]);
  const initialStamp = stamp(initial);
  assert.match(initialStamp, /^[a-f0-9]{64}$/);
  assert(!initialStamp.includes(id1) && !initialStamp.includes(t1) && !initialStamp.includes(token));
  for (const updated of [
    await collect(news, [row(id1, t2, newsProps)]),
    await collect(news, [row(id1, t1, newsProps), row(id2, t1, newsProps)]),
    await collect(news, []), // stop checkbox, deletion or trash removes it from query
  ]) assert.notEqual(stamp(updated), initialStamp);
  const none = await collect(playbooks, []);
  const approved = await collect(playbooks, [row(id1, t1, pbProps)]);
  assert.notEqual(stamp(none), stamp(approved));
  assert.notEqual(stamp(initial, sha2), initialStamp);
  assert.notEqual(stamp(initial, sha1, 'rotated-test-secret'), initialStamp);
});

test('private Playbooks drafts never enter the metadata snapshot', async () => {
  const sections = [playbooks];
  const storage = [
    row(id1, t1, pbProps),
    row(id2, t1, { Pubblica: { checkbox: false }, Stato: { status: { name: 'Da valutare' } } }),
  ];
  const mockedQuery = (_, body) => {
    assert.equal(body.filter.and[0].checkbox.equals, true);
    return page(storage.filter((item) => publicationGate(playbooks).accepts(item.properties)));
  };
  const initial = stamp(await collectMetadata(sections, mockedQuery));
  storage[1].last_edited_time = t2;
  assert.equal(stamp(await collectMetadata(sections, mockedQuery)), initial);
  storage[1].properties = pbProps;
  assert.notEqual(stamp(await collectMetadata(sections, mockedQuery)), initial);
});

test('missing marker, changed snapshot and forced reconciliation trigger build; unchanged skips', () => {
  const first = stamp([]);
  const changed = stamp([['news', [[id1, t1]]]]);
  assert.equal(requiresBuild(first, first), false);
  assert.equal(requiresBuild(first, changed), true);
  assert.equal(requiresBuild(first, null), true);
  assert.equal(requiresBuild(first, '<html>'), true);
  assert.equal(requiresBuild(first, first, true), true);
});

test('fail closed for query errors, invalid rows, partial response and broken pagination', async () => {
  for (const result of [
    { results: [], has_more: true, next_cursor: null },
    { results: [], has_more: false, request_status: { type: 'incomplete' } },
    page([row(id1, '', newsProps)]),
    page([row(id1, t1, newsProps), row(id1, t1, newsProps)]),
    page([{ ...row(id1, t1, newsProps), in_trash: true }]),
  ]) await assert.rejects(collectMetadata([news], async () => result));
  await assert.rejects(collectMetadata([news], async () => ({ results: [], has_more: true, next_cursor: 'repeated' })));
  await assert.rejects(collectMetadata([news], async () => { throw Object.assign(new Error('Notion answered 403'), { status: 403 }); }), /403/);
});

test('onboarding mirrors the importer without leaking inaccessible entries', async () => {
  const missing = await collectMetadata([{ ...playbooks, onboarding: true }], async () => {
    throw Object.assign(new Error('Notion answered 404'), { status: 404 });
  });
  assert.deepEqual(missing, [['playbooks', null]]);
  const connected = await collect(playbooks, []);
  assert.notEqual(stamp(missing), stamp(connected));
});


test('workflow checks every five minutes and verifies the built marker before deployment', async () => {
  const { readFile } = await import('node:fs/promises');
  const workflow = await readFile(new URL('../.github/workflows/site.yml', import.meta.url), 'utf8');
  assert.match(workflow, /cron: '3 \* \* \* \*'/);
  assert.match(workflow, /cron: '8-58\/5 \* \* \* \*'/);
  assert.match(workflow, /github\.event\.schedule == '3 \* \* \* \*'/);
  assert.match(workflow, /github\.sha/);
  assert.match(workflow, /cmp public\/notion-sync-sha256\.txt dist\/notion-sync-sha256\.txt/);
  assert.ok(workflow.indexOf('uses: withastro/action@v6') < workflow.indexOf('run: node scripts/notion-sync.mjs verify'));
  assert.ok(workflow.indexOf('run: node scripts/notion-sync.mjs verify') < workflow.indexOf('uses: actions/deploy-pages@v5'));
});
