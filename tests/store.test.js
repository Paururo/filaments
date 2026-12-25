// Where the page takes the list from. Run with: node --test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { FIELDS } from '../js/data.js';

const TWO = `${FIELDS.join(',')}\nF001,Bambu Lab,PLA Basic,Orange,,,1000,800,,,,open,,2026-01-02,\nF002,Bambu Lab,PLA Matte,Charcoal,,,1000,,,,,sealed,,2026-01-03,\n`;
let copy, api, asked;
globalThis.fetch = async address => {
  asked.push(address);
  if (address.startsWith('https://api.github.com')) return new Response(api ?? '{}', { status: api ? 200 : 403 });
  return new Response(address === 'data/filaments.csv' ? copy : readFileSync(new URL(`../${address}`, import.meta.url)));
};
globalThis.location = { hostname: '127.0.0.1' };
const { Store } = await import('../js/store.js');
globalThis.location = { hostname: 'paururo.github.io' };
const { Store: Online } = await import('../js/store.js?online');
const open = async (Kind, options) => { const store = new Kind(); await store.load(options); return store; };

beforeEach(() => { copy = TWO; api = null; asked = []; });

test('the list, with what the catalogue knows', async () => {
  const store = await open(Store);
  assert.equal(store.example, false);
  assert.deepEqual(store.list.map(s => [s.id, s.code, s.hex, s.left_g]), [['F001', '10300', '#FF6A13', '800'], ['F002', '11101', '#000000', '1000']]);
});

test('the example is shown while the list is empty, or if it is asked for', async () => {
  assert.equal((await open(Store, { demo: true })).example, true);
  copy = `${FIELDS.join(',')}\n`;
  const store = await open(Store);
  assert.ok(store.example && store.list.length > 20);
});

test('GitHub is asked first, and the copy of the page is used when it has no answers left', async () => {
  const from = () => asked.filter(a => a.includes('filaments.csv')).map(a => (a.startsWith('https') ? 'GitHub' : 'copy'));
  assert.equal((await open(Online)).list.length, 2);
  assert.deepEqual(from(), ['GitHub', 'copy']);
  asked = [];
  api = TWO.split('\n').slice(0, 2).join('\n');
  assert.equal((await open(Online)).list.length, 1);
  assert.deepEqual(from(), ['GitHub']);
});

test('the latest commits, asked for once', async () => {
  const store = await open(Online);
  await assert.rejects(store.history(), /403/);
  api = JSON.stringify([{ html_url: 'https://github.com/x', commit: { message: 'F001 has 650 g left\n\nWeighed.', author: { date: '2026-12-26T10:00:00Z' } } }]);
  asked = [];
  for (let i = 0; i < 2; i++) assert.deepEqual(await store.history(), [{ date: '2026-12-26', text: 'F001 has 650 g left', address: 'https://github.com/x' }]);
  assert.equal(asked.length, 1);
});
