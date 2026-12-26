// Run with: node --test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as data from '../js/data.js';

const file = name => readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8');
const bambu = JSON.parse(file('bambu.json')), HEAD = data.FIELDS.join(',');
const read = (...rows) => data.readList(`${[HEAD, ...rows].join('\n')}\n`, bambu);
const { list: example, problems } = data.readList(file('example.csv'), bambu);

test('a row only needs what the catalogue does not know', () => {
  const wanted = { id: 'F001', brand: 'Bambu Lab', material: 'PLA Matte', colour: 'Charcoal', code: '11101', hex: '#000000', total_g: '1000', left_g: '650', outer_mm: '', inner_mm: '', width_mm: '', status: 'open', location: 'X1C slot 1', added: '2026-12-25', notes: 'a, "b" c' };
  for (const row of [
    'F001,Bambu Lab,PLA Matte,Charcoal,11101,#000000,1000,650,,,,open,X1C slot 1,2026-12-25,"a, ""b"" c"',
    'F001,Bambu Lab,PLA Matte,Charcoal,,,1000,650,,,,open,X1C slot 1,2026-12-25,"a, ""b"" c"',
    'F001,,,,11101,,1000,650,,,,open,X1C slot 1,2026-12-25,"a, ""b"" c"',
    ' f001 ,bambu, pla matte,CHARCOAL,,000000,1000 g,"649,6",,,,Open,"x1c, 1",2026-12-25,"a, ""b""\nc"',
  ]) assert.deepEqual(read(row), { list: [wanted], problems: [] }, row);
});

test('sealed spools are full and empty ones are nowhere', () => {
  const { list, problems: none } = read('F001,,,,11101,,1000,,,,,sealed,,,', 'F002,,,,11101,,1000,300,,,,empty,X1C slot 1,,', 'F003,,,,11101,,1000,,,,,open,,,', 'F004,eSUN,PLA+,Fire red,,#c8102e #FFFFFF,,,,,,open,Dry box,,');
  assert.deepEqual(none, []);
  assert.deepEqual(list.map(s => [s.left_g, s.location]), [['1000', ''], ['0', ''], ['', ''], ['', 'Dry box']]);
  assert.equal(list[3].hex, '#C8102E #FFFFFF');
});

test('a list saved by Excel is the same list', () => {
  const text = file('example.csv');
  for (const other of [`\uFEFF${text}`, text.replaceAll('\n', '\r\n'), text.replaceAll(',', ';'), `${text}\n,,,,,,,,,,,\n`, text.trimEnd()]) assert.deepEqual(data.readList(other, bambu), { list: example, problems: [] });
  assert.deepEqual(data.readList(`${HEAD}\n`, bambu), { list: [], problems: [] });
});

test('mistakes are told, with their line', () => {
  const good = 'F001,,,,11101,,1000,650,,,,open,X1C slot 1,,';
  for (const [row, text] of [
    ['F002,,,,11101,,1000,650,,,,open,,', 'This row has 14 cells instead of 15. A text with a comma needs quotes around it.'],
    ['F001,,,,11101,,1000,650,,,,open,,,', 'There is another F001.'],
    ['12,,,,11101,,1000,650,,,,open,,,', 'The id must look like F001.'],
    [',,,,11101,,1000,650,,,,open,,,', 'The id must look like F001.'],
    ['F002,Bambu Lab,PLA Basic,Charcoal,11101,,1000,650,,,,open,,,', 'The code 11101 is for PLA Matte Charcoal.'],
    ['F002,Bambu Lab,PLA Matte,Charcoall,,,1000,650,,,,open,,,', 'This colour is not in the Bambu Lab catalogue, so it needs a hex, like #A1B2C3.'],
    ['F002,eSUN,PLA Matte,Charcoal,11101,,1000,650,,,,open,,,', 'This colour is not in the Bambu Lab catalogue, so it needs a hex, like #A1B2C3.'],
    ['F002,eSUN,PLA+,,,#A1B2C3,1000,650,,,,open,,,', 'The colour is missing.'],
    ['F002,eSUN,PLA+,Red,,red,1000,650,,,,open,,,', 'The hex must look like #A1B2C3.'],
    ['F002,,,,11101,,1000,650,,,,used,,,', 'The status must be sealed, open or empty.'],
    ['F002,,,,11101,,1000,650,,,,,,,', 'The status must be sealed, open or empty.'],
    ['F002,,,,11101,,1000,,,,,sealed,A1 slot 1,,', 'A sealed spool cannot be in a printer.'],
    ['F002,,,,11101,,1000,650,,,,open,A1 slot 5,,', 'The slots of a printer go from 1 to 4.'],
    ['F002,,,,11101,,1000,650,,,,open,X1C slot 1,,', 'F001 is in X1C slot 1 too.'],
    ['F002,,,,11101,,1000,half,,,,open,,,', 'left_g must be a number of grams.'],
    ['F002,,,,11101,,500,650,,,,open,,,', 'There are 650 g left, and a full spool has 500 g.'],
    ['F002,,,,11101,,1000,650,,,,open,,25/12/2026,', 'The date must look like 2026-12-25.'],
    ['F002,,,,11101,,1000,650,,,,open,,2026-25-12,', 'The date must look like 2026-12-25.'],
  ]) assert.deepEqual(read(good, '', row).problems.map(p => [p.line, p.text]), [[4, text]], row);
  const { list, problems: all } = read(good, 'F001,eSUN,PLA+,Red,,,1000,3,,,,used,,,', ',,,,11101,,1000,3,,,,open,,,');
  assert.deepEqual([list.map(s => s.left_g), all.map(p => p.line)], [['650'], [3, 3, 3, 4]], 'everything is told at once, and the first of two with the same id stays');
  assert.deepEqual(data.readList('id,brand,material,color,code,hex,total_g,left_g,outer_mm,inner_mm,width_mm,status,location,added,notes\n', bambu).problems, [{ line: 1, text: 'The column colour is missing.' }]);
});

test('the size of a spool', () => {
  const size = (...mm) => { const { list: [s], problems: found } = read(`F001,,,,11101,,1000,650,${mm.join()},open,,,`); return [s.outer_mm, s.inner_mm, s.width_mm, ...found.map(p => p.text)]; };
  assert.deepEqual(size('200', '55', '67'), ['200', '55', '67']);
  assert.deepEqual(size('200 mm', '"55,04"', '65.6MM'), ['200', '55', '65.6']);
  assert.deepEqual(size('', '', '62'), ['', '', '62']);
  assert.deepEqual(size('20', '5.5', '6.7'), ['', '', '', 'outer_mm must be in millimetres, like 200.', 'inner_mm must be in millimetres, like 55.', 'width_mm must be in millimetres, like 67.'], 'centimetres');
  assert.deepEqual(size('2000', '', 'thin'), ['', '', '', 'outer_mm must be in millimetres, like 200.', 'width_mm must be in millimetres, like 67.']);
  assert.deepEqual(size('100', '100', '60'), ['100', '', '60', 'The inner diameter must be smaller than the outer one.']);
});

test('what fits in each AMS', () => {
  // Bambu Lab: up to 202 mm across and 50 to 68 mm wide for the AMS; a hole of 53 to 58 mm and 40 to 68 mm wide for the AMS lite
  const fit = mm => { const [outer_mm, inner_mm, width_mm] = mm.split(' ').map(v => (v === '-' ? '' : v)); return data.fit({ outer_mm, inner_mm, width_mm }); };
  for (const [size, ...wanted] of [
    ['200 55 67', 'X1C yes', 'A1 yes'],
    ['197 53 50', 'X1C yes', 'A1 yes'],
    ['202 58 68', 'X1C yes', 'A1 yes'],
    ['196.9 52.9 49.9', 'X1C no width_mm -0.1', 'A1 no inner_mm -0.1'],
    ['202.1 58.1 68.1', 'X1C no outer_mm 0.1 width_mm 0.1', 'A1 no inner_mm 0.1 width_mm 0.1'],
    ['200 55 40', 'X1C no width_mm -10', 'A1 yes'],
    ['200 55 39.9', 'X1C no width_mm -10.1', 'A1 no width_mm -0.1'],
    ['300 55 60', 'X1C no outer_mm 98', 'A1 maybe'],
    ['300 73 60', 'X1C no outer_mm 98', 'A1 no inner_mm 15'],
    ['- - -', 'X1C ', 'A1 '],
    ['200 - 60', 'X1C yes', 'A1 '],
    ['190 - -', 'X1C ', 'A1 '],
    ['195 80 57', 'X1C yes', 'A1 no inner_mm 22'],
    ['166 50 55', 'X1C yes', 'A1 no inner_mm -3'],
    ['205 50 51', 'X1C no outer_mm 3', 'A1 no inner_mm -3'],
    ['200 50 75', 'X1C no width_mm 7', 'A1 no inner_mm -3 width_mm 7'],
  ]) assert.deepEqual(fit(size).map(f => [`${f.printer} ${f.verdict}`, ...f.checks.filter(c => c.off).map(c => `${c.name} ${c.off}`)].join(' ')), wanted, size);
  const which = (name, sizes) => sizes.map(size => fit(size).map(f => Number(f[name])).join(''));
  assert.deepEqual(which('tight', ['200 55 67', '201.1 55 60', '201 57 67', '200 53.9 60', '203 60 67.5']), ['00', '10', '00', '01', '00']);
  // under 197 mm across it goes in the AMS, but it may not turn well
  assert.deepEqual(which('small', ['200 55 67', '197 55 67', '196.9 55 67', '166 50 55', '- 55 67']), ['00', '00', '10', '10', '00']);
  // plastic can be added to a spool that is small or has a big hole, and not taken away
  assert.deepEqual(which('adapter', ['200 55 67', '190 55 45', '210 55 67', '190 55 70', '200 73 67', '200 50 67', '200 73 39']), ['00', '10', '00', '00', '01', '00', '11']);
});

test('the page can work with any list, however broken', () => {
  let seed = 7;
  const text = file('example.csv'), any = n => { seed = (seed * 48271) % 2147483647; return seed % n; }, bits = [',', '"', '\n', ';', '#', 'x', '', '-9', 'X1C slot 1', '\uFEFF'];
  for (let round = 0; round < 400; round++) {
    let broken = text;
    for (let i = 0; i <= any(12); i++) { const at = any(broken.length); broken = broken.slice(0, at) + bits[any(bits.length)] + broken.slice(at + any(30)); }
    const { list } = data.readList(broken, bambu);
    assert.equal(new Set(list.map(s => s.id)).size, list.length);
    for (const s of list) {
      assert.ok(data.hexes(s).every(hex => /^#[0-9A-F]{6}$/.test(hex)) && data.STATUSES.includes(s.status), JSON.stringify(s));
      assert.ok(/^\d*$/.test(s.left_g + s.total_g) && s.id, JSON.stringify(s));
      assert.ok(data.share(s) >= 0 && data.share(s) <= 1);
    }
    for (const order of ['id', 'left', 'material', 'place', 'colour']) data.sortSpools(data.filterSpools(list, { text: 'pla' }), order);
    data.palettes(list, 4); data.loads(list); data.missingColours(list, bambu.colours, 2);
  }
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
  const list = example;
  assert.ok(list.length > 20);
  assert.deepEqual(problems, []);
  assert.ok(data.filterSpools(list, {}).every(s => s.status !== 'empty'));
  assert.ok(data.filterSpools(list, { grams: 500 }).every(s => data.left(s) >= 500));
  assert.ok(data.filterSpools(list, { status: 'low' }).every(s => data.left(s) <= data.LOW));
  assert.equal(data.filterSpools(list, { text: 'zzz' }).length, 0);
  assert.ok(data.filterSpools(list, { text: 'blue matte' }).length > 0);
  assert.deepEqual(['Hardened', '65.6'].map(text => data.filterSpools(list, { text }).length), [1, 0], 'the sizes are not words to look for');
});

test('combinations never hold two colours that look alike', () => {
  const list = example;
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
  const list = example;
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
