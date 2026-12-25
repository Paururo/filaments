// The changes that wait in the browser, and how they are sent. Run with: node --test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { applyChanges, FIELDS } from '../js/data.js';

const kept = new Map();
let served = '';
globalThis.location = { hostname: '127.0.0.1' };
globalThis.localStorage = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: key => kept.delete(key) };
globalThis.fetch = async address => new Response(address === 'data/filaments.csv' ? served : readFileSync(new URL(`../${address}`, import.meta.url)));
const { issueAddress, Store } = await import('../js/store.js');

const HEAD = `${FIELDS.join(',')}\n`;
const TWO = `${HEAD}F001,Bambu Lab,PLA Basic,Orange,10300,#FF6A13,1000,800,open,,2026-01-02,\nF002,Bambu Lab,PLA Matte,Charcoal,11101,#000000,1000,1000,sealed,,2026-01-03,\n`;
const ORANGE = { brand: 'Bambu Lab', material: 'PLA Basic', colour: 'Orange', code: '10300', hex: '#FF6A13', total_g: '1000', left_g: '1000', status: 'sealed' };
const fresh = async (csv = TWO) => { served = csv; const store = new Store(); await store.load(); store.watch = () => {}; return store; };
const inAddress = address => JSON.parse(new URL(address).searchParams.get('body').match(/```json\n(.*)\n```/s)[1]).changes;

beforeEach(() => kept.clear());

test('an empty file shows the example, and the first spool ends it', async () => {
  const store = await fresh(HEAD);
  assert.ok(store.example && store.list.length > 20);
  store.update(['F001', { left_g: '5' }]);
  assert.deepEqual(store.pending, []);
  store.add(ORANGE);
  assert.equal(store.example, false);
  assert.deepEqual(store.list.map(s => s.id), ['F001']);
});

test('changes to the same spool are one change', async () => {
  const store = await fresh();
  store.update(['F001', { left_g: '700' }]);
  store.update(['F001', { left_g: '650', location: 'X1C slot 1' }]);
  assert.deepEqual(store.pending, [{ action: 'update', id: 'F001', spool: { left_g: '650', location: 'X1C slot 1' } }]);
  store.update(['F001', { left_g: '800', location: '' }]);
  assert.deepEqual(store.pending, [], 'back to what the file says');
});

test('changes to a new spool go in the spool that is added', async () => {
  const store = await fresh();
  const { ids } = store.add(ORANGE, 3);
  assert.deepEqual(ids, ['F003', 'F004', 'F005']);
  store.update(['F004', { status: 'open', left_g: '420' }]);
  assert.deepEqual(store.pending.map(c => [c.action, c.spool.left_g]), [['add', '1000'], ['add', '420'], ['add', '1000']]);
  store.remove('F003');
  assert.deepEqual(store.pending.map(c => c.spool.left_g), ['420', '1000']);
  assert.deepEqual(store.list.map(s => s.id), ['F001', 'F002', 'F003', 'F004']);
});

test('equal spools are sent with a count, and come back one by one', async () => {
  const store = await fresh();
  store.add(ORANGE, 3);
  store.remove('F002');
  const sent = store.issue();
  assert.deepEqual(inAddress(sent.address).map(c => [c.action, c.count ?? 1]), [['add', 3], ['remove', 1]]);
  store.send(sent);
  assert.equal(store.pending.length, 0);
  assert.equal(store.list.length, 4, 'they are still on the shelf');
  store.recall(true);
  assert.deepEqual(store.pending.map(c => c.action), ['add', 'add', 'add', 'remove']);
});

test('undo gives back what there was', async () => {
  const store = await fresh();
  store.update(['F002', { status: 'open' }]);
  const before = structuredClone(store.pending), undo = store.remove('F002');
  assert.equal(store.list.length, 1);
  undo();
  assert.deepEqual(store.pending, before);
  assert.equal(store.list.length, 2);
});

test('a second visit remembers the changes, until the file has them', async () => {
  const first = await fresh();
  first.update(['F001', { left_g: '10' }]);
  const second = await fresh();
  assert.equal(second.list[0].left_g, '10');
  second.send(second.issue());
  const rows = applyChanges(second.saved, second.sent.changes, '2026-02-01');
  const third = await fresh(`${HEAD}${rows.map(row => FIELDS.map(f => row[f]).join(',')).join('\n')}\n`);
  assert.equal(third.sent, null);
  assert.deepEqual([third.pending, third.list[0].left_g], [[], '10']);
});

test('a change to a spool that is no longer in the file is forgotten', async () => {
  const store = await fresh();
  store.update(['F002', { left_g: '3', status: 'open' }]);
  const later = await fresh(TWO.split('\n').slice(0, 2).join('\n'));
  assert.deepEqual([later.pending, later.list.map(s => s.id)], [[], ['F001']]);
});

test('the copy of the page is used when the API has no answers left', async t => {
  const { fetch, location, setTimeout } = globalThis, asked = [];
  t.after(() => Object.assign(globalThis, { fetch, location, setTimeout }));
  globalThis.location = { hostname: 'paururo.github.io' };
  globalThis.document = { hidden: false };
  const online = await import('../js/store.js?online');
  let api = '', copy = TWO;
  globalThis.fetch = async address => {
    asked.push(address.includes('api.github.com') ? 'api' : 'copy');
    if (asked.at(-1) === 'api') return new Response(api || '{}', { status: api ? 200 : 403 });
    return new Response(copy);
  };
  const store = new online.Store();
  await store.load();
  assert.deepEqual([asked.splice(0), store.list.length], [['api', 'copy'], 2]);

  store.remove('F002');
  const saved = new Promise(done => store.addEventListener('saved', done));
  globalThis.setTimeout = done => { if (asked.length === 4) copy = TWO.split('\n').slice(0, 2).join('\n'); return setImmediate(done); };
  store.send(store.issue());
  await saved;
  assert.deepEqual([asked.splice(0), store.sent, store.list.length], [['api', 'copy', 'api', 'copy', 'api', 'copy'], null, 1]);

  api = TWO;
  await store.load();
  assert.deepEqual([asked, store.list.length], [['api'], 2], 'with answers left, only the API');
});

test('an address is never too long for GitHub', async () => {
  const store = await fresh();
  for (let i = 0; i < 90; i++) store.add({ ...ORANGE, colour: `Colour number ${i}`, notes: 'x'.repeat(40) });
  const { n, address } = store.issue();
  assert.ok(n > 5 && n < 90 && address.length <= 7400, `${n} changes in ${address.length}`);
  assert.ok(issueAddress(store.pending.slice(0, n + 1)).length > 7400, 'as many as fit');
});
