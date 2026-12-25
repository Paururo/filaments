// Run with: node --test
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as data from '../js/data.js';

const file = name => new URL(name, import.meta.url);
const bambu = JSON.parse(readFileSync(file('../data/bambu.json'), 'utf8'));
const python = JSON.parse(execFileSync('python3', [file('test_apply_change.py').pathname, '--results'], { encoding: 'utf8' }));
const cases = JSON.parse(readFileSync(file('cases.json'), 'utf8'));

test('the page applies changes as the script does', () => {
  cases.forEach((item, i) => {
    let rows = null;
    try { rows = data.applyChanges(python.start, item.changes, python.day); } catch (error) {
      assert.ok(error instanceof data.ChangeError, `${item.name}: ${error}`);
    }
    assert.deepEqual(rows, python.results[i].rows, item.name);
  });
});

test('saved changes are recognised', () => {
  for (const [i, item] of cases.entries()) {
    const rows = python.results[i].rows;
    if (!rows || item.name.includes('then change')) continue;
    assert.equal(data.hasChanges(rows, item.changes, python.start), true, item.name);
    assert.equal(data.hasChanges(python.start, item.changes, python.start), false, item.name);
  }
});

test('CSV with quotes, commas and an empty list', () => {
  const [row] = data.parseCSV('id,notes\nF001,"a, ""b""\nc"\n');
  assert.deepEqual(row, { id: 'F001', notes: 'a, "b"\nc' });
  assert.deepEqual(data.parseCSV('id,notes\n'), []);
  assert.deepEqual(data.parseCSV(''), []);
});

test('CIEDE2000 matches the published test pairs', () => {
  // Sharma, Wu and Dalal, Color Research and Application 30 (2005) 21-30, table 1
  for (const [a, b, value] of [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
    [[90.9257, -0.5406, -0.9208], [88.6381, -0.8985, -0.7239], 1.5381],
    [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
  ]) assert.equal(data.deltaE(a, b).toFixed(4), value.toFixed(4));
});

test('grams to metres agrees with Bambu Studio', () => {
  // 39.52 g of PLA Matte were 12.45 m in a sliced project
  assert.equal(data.metres(39.52, 'PLA Matte', bambu).toFixed(2), '12.45');
  assert.equal(data.metres(100, 'Something new', bambu), null);
  assert.ok(data.metres(100, 'PLA+ 2.0', bambu) > 30);
});

test('finish and colour family', () => {
  const name = (material, colour) => data.finish(material, colour);
  assert.equal(name('PLA Matte'), 'matte');
  assert.equal(name('PETG Matte'), 'matte');
  assert.equal(name('PETG Translucent'), 'clear');
  assert.equal(name('PLA-CF'), 'carbon');
  assert.equal(name('PETG HF'), 'gloss');
  assert.equal(name('PLA+'), 'plain');
  const wanted = { '#FFFFFF': 'Neutral', '#000000': 'Neutral', '#C12E1F': 'Red', '#FF6A13': 'Orange', '#FEC600': 'Yellow',
    '#00AE42': 'Green', '#00B1B7': 'Teal', '#0056B8': 'Blue', '#0A2989': 'Blue', '#5E43B7': 'Purple', '#F55A74': 'Pink',
    '#EC008C': 'Pink', '#7D6556': 'Brown', '#E8DBB7': 'Cream', '#950051': 'Purple' };
  for (const [hex, family] of Object.entries(wanted)) assert.equal(data.hueName(hex), family, hex);
});

test('filters', () => {
  const list = data.parseCSV(readFileSync(file('../data/example.csv'), 'utf8'));
  assert.ok(list.length > 20);
  assert.ok(data.filterSpools(list, {}).every(s => s.status !== 'empty'));
  assert.ok(data.filterSpools(list, { grams: 500 }).every(s => data.left(s) >= 500));
  assert.ok(data.filterSpools(list, { status: 'low' }).every(s => data.left(s) <= data.LOW));
  assert.equal(data.filterSpools(list, { text: 'zzz' }).length, 0);
  assert.ok(data.filterSpools(list, { text: 'blue matte' }).length > 0);
  for (const s of list) assert.deepEqual(data.cleanSpool(s), s, `${s.id} is written as the script would`);
});

test('combinations never hold two colours that look alike', () => {
  const list = data.parseCSV(readFileSync(file('../data/example.csv'), 'utf8'));
  for (let seed = 0; seed < 12; seed++) {
    for (const size of [2, 3, 4]) {
      for (const set of data.palettes(list, size, seed)) {
        assert.equal(new Set(set.spools).size, size);
        assert.ok(data.closestPair(set.spools).gap >= data.HARD_TO_TELL, `${set.name} ${seed}`);
      }
    }
  }
  for (const s of list) for (const { spools } of data.goesWith(s, list)) assert.ok(!spools.includes(s));
});

test('missing colours are far from the shelf', () => {
  const list = data.parseCSV(readFileSync(file('../data/example.csv'), 'utf8'));
  for (const c of data.missingColours(list, bambu.colours)) assert.ok(list.every(s => s.status === 'empty' || data.nearest(s, c.hex[0]) > 8));
  assert.equal(data.missingColours([], bambu.colours).length, 6);
});

test('spools in the printers', () => {
  const at = location => data.loadedIn({ location });
  assert.deepEqual(at('X1C slot 3'), { printer: 'X1C', slot: 3 });
  assert.deepEqual(at(' a1, 4 '), { printer: 'A1', slot: 4 });
  for (const printer of Object.keys(data.PRINTERS)) assert.deepEqual(at(data.slotName(printer, 2)), { printer, slot: 2 });
  for (const place of ['', 'Dry box', 'X1C', 'X1C slot 5', 'A10 slot 1', 'Box A1 2']) assert.equal(at(place), null, place);
  const spool = (id, location, status = 'open') => ({ id, location, status });
  const { X1C, A1 } = data.loads([spool('F001', 'X1C slot 1'), spool('F002', 'X1C slot 1'), spool('F003', 'A1 slot 2', 'empty'), spool('F004', 'A1 slot 4'), spool('F005', '')]);
  assert.deepEqual(X1C.map(s => s?.id ?? '-'), ['F001', '-', '-', '-']);
  assert.deepEqual(A1.map(s => s?.id ?? '-'), ['-', '-', '-', 'F004']);
});

test('main colours of a picture', () => {
  const pixels = [...Array(700).fill([250, 250, 250]), ...Array(250).fill([20, 60, 180]), ...Array(50).fill([230, 40, 30])];
  assert.deepEqual(data.mainColours(pixels).map(c => c.hex), ['#FAFAFA', '#143CB4', '#E6281E']);
  assert.deepEqual(data.mainColours([]), []);
});
