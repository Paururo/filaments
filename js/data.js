// The data of the shelf and the colour maths. Nothing here touches the page, so
// the tests can run it on its own.

export const FIELDS = ['id', 'brand', 'material', 'colour', 'code', 'hex', 'total_g', 'left_g',
  'outer_mm', 'inner_mm', 'width_mm', 'status', 'location', 'added', 'notes'];
export const STATUSES = ['sealed', 'open', 'empty'];
export const LOW = 150; // grams left from which a spool counts as running low

/* ---------- the list ---------- */

// The rows of a CSV, each with the line where it starts. A Spanish Excel writes ; between the cells.
function cut(text) {
  const rows = [], between = /^[^\n,]*;/.test(text) ? ';' : ',';
  let cells = [], cell = '', quoted = false, line = 1, start = 1;
  const end = () => { rows.push({ line: start, cells: [...cells, cell].map(c => c.trim().replace(/\s+/g, ' ')) }); cells = []; cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === between) { cells.push(cell); cell = ''; }
    else if (c === '\n') { end(); start = line; }
    else cell += c;
  }
  end();
  return rows.filter(row => row.cells.some(Boolean)); // without the empty lines
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// A number as people write it: 1000, 1000 g or 649,6. Blank text gives null, and other text NaN.
function amountIn(text, unit) {
  const digits = text.trim().replace(new RegExp(`\\s*${unit}$`, 'i'), '').replace(',', '.');
  if (!digits) return null;
  return /^\d{1,5}(\.\d+)?$/.test(digits) ? Number(digits) : NaN;
}

// Reads the list, and says what is wrong in it. The page shows as much as it can of a list with
// mistakes, and the check that runs on every commit does not let them pass.
export function readList(text, bambu) {
  const [head = { cells: [] }, ...rows] = cut(text);
  const names = head.cells.map(name => name.toLowerCase()), list = [], problems = [], slots = {};
  for (const name of FIELDS) if (!names.includes(name)) problems.push({ line: 1, text: `The column ${name} is missing.` });

  for (const { line, cells } of rows) {
    const s = Object.fromEntries(FIELDS.map(name => [name, cells[names.indexOf(name)] ?? '']));
    s.id = s.id.toUpperCase();
    const wrong = message => problems.push({ line, id: s.id, text: message });
    if (cells.length !== names.length) wrong(`This row has ${cells.length} cells instead of ${names.length}. A text with a comma needs quotes around it.`);

    const twin = list.find(o => same(o.id, s.id));
    if (twin) wrong(`There is another ${twin.id}.`);
    else if (!/^F\d{3,}$/.test(s.id)) wrong('The id must look like F001.');

    // What the catalogue knows does not need to be written: the code is enough, or the name.
    const known = (!s.brand || /^bambu/i.test(s.brand)) && bambu.colours.find(c => (s.code ? c.code === s.code : same(c.material, s.material) && same(c.colour, s.colour)));
    if (known) {
      const { material, colour, code } = known;
      if (same(s.material || material, material) && same(s.colour || colour, colour)) Object.assign(s, { brand: 'Bambu Lab', material, colour, code });
      else wrong(`The code ${code} is for ${material} ${colour}.`);
      s.hex ||= known.hex.join(' ');
    }
    for (const name of ['brand', 'material', 'colour']) if (!s[name]) wrong(`The ${name} is missing.`);

    const paints = s.hex.toUpperCase().split(/\s+/).filter(Boolean).map(v => `#${v.replace('#', '')}`);
    if (!paints.length) wrong('This colour is not in the Bambu Lab catalogue, so it needs a hex, like #A1B2C3.');
    else if (!paints.every(v => /^#[0-9A-F]{6}$/.test(v))) { wrong('The hex must look like #A1B2C3.'); paints.length = 0; }
    s.hex = paints.join(' ') || '#8C9396';

    const place = loadedIn(s);
    s.status = s.status.toLowerCase();
    if (!STATUSES.includes(s.status)) { wrong('The status must be sealed, open or empty.'); s.status = 'open'; }
    if (place && s.status === 'sealed') { wrong('A sealed spool cannot be in a printer.'); s.status = 'open'; }
    if (/^(x1c|a1) slot/i.test(s.location) && !place) wrong('The slots of a printer go from 1 to 4.');
    if (place && s.status !== 'empty') {
      s.location = slotName(place.printer, place.slot);
      if (slots[s.location]) { wrong(`${slots[s.location]} is in ${s.location} too.`); s.location = ''; } else slots[s.location] = s.id;
    }

    for (const name of ['total_g', 'left_g']) {
      const grams = amountIn(s[name], 'g');
      if (Number.isNaN(grams)) wrong(`${name} must be a number of grams.`);
      s[name] = grams === null || Number.isNaN(grams) ? '' : String(Math.round(grams));
    }
    for (const name of Object.keys(SIZES)) {
      const mm = millimetres(name, s[name]);
      if (Number.isNaN(mm)) wrong(`${name} must be in millimetres, like ${SIZES[name].usual}.`);
      s[name] = mm ? String(mm) : '';
    }
    if (s.outer_mm && Number(s.inner_mm) >= Number(s.outer_mm)) { wrong('The inner diameter must be smaller than the outer one.'); s.inner_mm = ''; }
    if (s.status === 'empty') Object.assign(s, { left_g: '0', location: '' });
    if (s.status === 'sealed') s.left_g ||= s.total_g;
    if (s.total_g && Number(s.left_g) > Number(s.total_g)) wrong(`There are ${s.left_g} g left, and a full spool has ${s.total_g} g.`);

    if (s.added && !(/^\d{4}-\d\d-\d\d$/.test(s.added) && Date.parse(s.added))) { wrong('The date must look like 2026-12-25.'); s.added = ''; }
    if (s.id && !twin) list.push(s);
  }
  return { list, problems };
}

/* ---------- the size of a spool ---------- */

// What is measured, in millimetres: the numbers that make sense, and the usual one.
export const SIZES = {
  outer_mm: { name: 'Outer diameter', least: 60, most: 400, usual: 200 },
  inner_mm: { name: 'Inner diameter', least: 10, most: 150, usual: 55 },
  width_mm: { name: 'Width', least: 15, most: 200, usual: 67 },
};

// One measure as it was written. Blank text gives null, and what makes no sense, like centimetres, NaN.
export function millimetres(name, text) {
  const mm = amountIn(text, 'mm'), { least, most } = SIZES[name];
  return mm === null || (mm >= least && mm <= most) ? mm && Math.round(mm * 10) / 10 : NaN;
}

// What fits in the AMS of each printer, in millimetres, as Bambu Lab says. For the AMS it also asks for
// 197 mm across, but a smaller spool does go in: that is only a warning, `small`.
export const SMALL = 197;
export const LIMITS = {
  X1C: { source: 'https://wiki.bambulab.com/en/knowledge-sharing/notes-AMS', outer_mm: [0, 202], width_mm: [50, 68] },
  A1: { source: 'https://wiki.bambulab.com/en/ams-lite/manual/faq', inner_mm: [53, 58], width_mm: [40, 68] },
};

// Whether a spool of this size fits in each AMS: 'yes', 'no', 'maybe', or '' if a measure is missing.
// `off` is how much a measure is over the limit, or under it if it is negative.
export function fit(size) {
  return Object.entries(LIMITS).map(([printer, { source, ...limits }]) => {
    const checks = Object.entries(limits).map(([name, [least, most]]) => {
      const value = size[name] ? Number(size[name]) : null;
      const off = value === null ? 0 : value < least ? value - least : Math.max(0, value - most);
      return { name, least, most, value, off: Math.round(off * 10) / 10 };
    });
    const wrong = checks.filter(c => c.off), blank = checks.some(c => c.value === null);
    const huge = Number(size.outer_mm) > LIMITS.X1C.outer_mm[1]; // the AMS lite has no limit for this
    const small = printer === 'X1C' && Number(size.outer_mm) > 0 && Number(size.outer_mm) < SMALL;
    return {
      printer, checks, source, huge, small,
      verdict: wrong.length ? 'no' : blank ? '' : huge ? 'maybe' : 'yes',
      tight: !wrong.length && checks.some(c => c.value !== null && Math.min(c.value - c.least, c.most - c.value) < 1),
      // plastic can be added round the spool or inside the hole, and not taken away
      adapter: wrong.length > 0 && wrong.every(c => (c.name === 'inner_mm' ? c.off > 0 : c.off < 0)),
    };
  });
}

/* ---------- a spool ---------- */

export const weighed = s => s.left_g !== '';
export const left = s => Number(s.left_g);
export const isLow = s => s.status !== 'empty' && weighed(s) && left(s) <= LOW;
export const hexes = s => s.hex.split(' ');
export const fullName = s => `${s.brand} ${s.material} ${s.colour}`;

// How full it is, from 0 to 1. A spool that was never weighed counts as full.
export function share(s) {
  if (s.status === 'empty') return 0;
  if (!weighed(s) || !Number(s.total_g)) return 1;
  return Math.min(1, left(s) / Number(s.total_g));
}

export const FAMILIES = ['PETG', 'PCTG', 'PET', 'ABS', 'ASA', 'TPU', 'PLA', 'PVA', 'PC', 'PA', 'HIPS'];
export const family = material => FAMILIES.find(name => material.toUpperCase().includes(name)) ?? 'Other';

// The look of the plastic, taken from the name of the material.
export function finish(material, colour = '') {
  const text = `${material} ${colour}`.toLowerCase();
  const found = [
    ['matte', /matte|matt\b/], ['silk', /silk/], ['metal', /metal|steel|copper|bronze/],
    ['sparkle', /sparkle|galaxy|glitter|stardust/], ['marble', /marble/], ['wood', /wood/], ['glow', /glow/],
    ['clear', /translucent|transparent|\bclear\b|frozen/], ['carbon', /-cf\b|-gf\b|carbon|glass fib/],
    ['foam', /aero|foam|lw-/], ['soft', /tpu|tpe|flex/], ['gloss', /petg|pctg|asa|abs/],
  ].find(([, pattern]) => pattern.test(text));
  return found ? found[0] : 'plain';
}

// Metres of 1.75 mm thread, or null when the density is not known.
export function metres(grams, material, bambu) {
  const density = bambu.density[material] ?? bambu.generic_density[family(material)];
  if (!density) return null;
  return grams / density / (Math.PI * 0.0875 ** 2) / 100;
}

/* ---------- colour ---------- */

const memo = new Map();
export function lab(hex) {
  let value = memo.get(hex);
  if (value) return value;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const f = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  value = [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  memo.set(hex, value);
  return value;
}

const RAD = Math.PI / 180;
export const chroma = hex => Math.hypot(lab(hex)[1], lab(hex)[2]);
export const hue = hex => (Math.atan2(lab(hex)[2], lab(hex)[1]) / RAD + 360) % 360;
export const hueGap = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);

// CIEDE2000, the difference between two colours as people see it.
export function deltaE([l1, a1, b1], [l2, a2, b2]) {
  const c = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7)));
  const [x1, x2] = [a1 * (1 + g), a2 * (1 + g)];
  const [c1, c2] = [Math.hypot(x1, b1), Math.hypot(x2, b2)];
  const angle = (x, y) => (x === 0 && y === 0 ? 0 : (Math.atan2(y, x) / RAD + 360) % 360);
  const [h1, h2] = [angle(x1, b1), angle(x2, b2)];
  let dh = 0, hm = h1 + h2;
  if (c1 * c2 !== 0) {
    dh = h2 - h1;
    if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
    hm = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : (h1 + h2 + (h1 + h2 < 360 ? 360 : -360)) / 2;
  }
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin(dh / 2 * RAD);
  const lm = (l1 + l2) / 2, cm = (c1 + c2) / 2;
  const t = 1 - 0.17 * Math.cos((hm - 30) * RAD) + 0.24 * Math.cos(2 * hm * RAD)
    + 0.32 * Math.cos((3 * hm + 6) * RAD) - 0.2 * Math.cos((4 * hm - 63) * RAD);
  const sl = 1 + 0.015 * (lm - 50) ** 2 / Math.sqrt(20 + (lm - 50) ** 2);
  const sc = 1 + 0.045 * cm, sh = 1 + 0.015 * cm * t;
  const rt = -2 * Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7)) * Math.sin(60 * RAD * Math.exp(-(((hm - 275) / 25) ** 2)));
  const [L, C, H] = [(l2 - l1) / sl, (c2 - c1) / sc, dH / sh];
  return Math.sqrt(L * L + C * C + H * H + rt * C * H);
}

export const colourGap = (a, b) => deltaE(lab(a), lab(b));
export const nearest = (s, hex) => Math.min(...hexes(s).map(h => colourGap(h, hex)));

// The colour families, in the order the shelf uses.
export const HUES = ['Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Purple', 'Pink', 'Brown', 'Cream', 'Neutral'];
export function hueName(hex) {
  const [l] = lab(hex), c = chroma(hex), h = hue(hex);
  if (c < 9 || (c < 14 && (l > 88 || l < 18))) return 'Neutral';
  if (h >= 35 && h < 106) {
    if (c < 32) return l > 78 ? 'Cream' : 'Brown';
    if (h >= 41.5 && l < 52 && c < 60) return 'Brown';
  }
  if (h < 20 && l > 50) return 'Pink';
  if (h < 35 && l > 58 && c < 50) return 'Pink';
  if (h < 45) return 'Red';
  if (h < 74 || (h < 78 && l < 70)) return 'Orange';
  if (h < 106 || (h < 112 && l > 95)) return 'Yellow';
  if (h < 170) return 'Green';
  if (h < 210) return 'Teal';
  if (h < 294 || (h < 305 && c > 55 && l < 36)) return 'Blue'; // dark blues lean to purple in CIELAB
  if (h < 330 || l < 45) return 'Purple';
  return 'Pink';
}

export function sortSpools(list, order, target) {
  const byId = (a, b) => a.id.localeCompare(b.id, 'en', { numeric: true });
  const grams = s => (weighed(s) ? left(s) : Infinity);
  const colour = s => {
    const hex = hexes(s)[0], group = HUES.indexOf(hueName(hex));
    // light to dark, then dark to light in the next family, so the row flows
    return [group, group % 2 ? lab(hex)[0] : -lab(hex)[0]];
  };
  const by = {
    id: byId,
    left: (a, b) => (grams(a) === grams(b) ? 0 : grams(a) - grams(b)) || byId(a, b),
    material: (a, b) => a.material.localeCompare(b.material) || compare(colour(a), colour(b)) || byId(a, b),
    place: (a, b) => (a.location || '~').localeCompare(b.location || '~') || compare(colour(a), colour(b)) || byId(a, b),
    colour: (a, b) => compare(colour(a), colour(b)) || byId(a, b),
    match: (a, b) => nearest(a, target) - nearest(b, target) || byId(a, b),
  }[order];
  return [...list].sort(by);
}
const compare = (x, y) => x[0] - y[0] || x[1] - y[1];

// Black or white, whichever reads better on the colour.
export const inkOn = hex => (lab(hex)[0] > 60 ? '#17201D' : '#FFFFFF');

export function filterSpools(list, { text = '', material = '', status = '', grams = 0 }) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter(s => {
    if (material && s.material !== material) return false;
    if (status === '' && s.status === 'empty') return false;
    if (status === 'low' && !isLow(s)) return false;
    if (STATUSES.includes(status) && s.status !== status) return false;
    if (grams && !(weighed(s) && left(s) >= grams)) return false;
    const all = `${FIELDS.filter(name => !SIZES[name]).map(name => s[name]).join(' ')} ${hexes(s).map(hueName).join(' ')}`.toLowerCase();
    return words.every(word => all.includes(word));
  });
}

/* ---------- combinations ---------- */

export const HARD_TO_TELL = 20; // below this difference two parts of a print blend together

// The smallest difference between any colour of one spool and any of the other.
export const gapBetween = (a, b) => Math.min(...hexes(a).flatMap(x => hexes(b).map(y => colourGap(x, y))));

// The pair of colours that is hardest to tell apart.
export function closestPair(list) {
  let best = null;
  list.forEach((a, i) => list.slice(i + 1).forEach((b, j) => {
    const gap = gapBetween(a, b);
    if (!best || gap < best.gap) best = { a, b, gap, at: [i, i + 1 + j] };
  }));
  return best;
}

// Spools of the shelf that go with one of them, a few by each rule.
export function goesWith(spool, list) {
  const hex = hexes(spool)[0], me = lab(hex), grey = chroma(hex) < 12;
  const others = list.filter(s => s.id !== spool.id && s.status !== 'empty' && nearest(s, hex) > HARD_TO_TELL);
  const pick = (name, score) => {
    const found = others.map(s => [score(hexes(s)[0]), s]).filter(([v]) => v !== null).sort((a, b) => a[0] - b[0]);
    const seen = [];
    for (const [, s] of found) {
      if (seen.every(o => colourGap(hexes(o)[0], hexes(s)[0]) > 10)) seen.push(s);
      if (seen.length === 3) break;
    }
    return seen.length ? [{ name, spools: seen }] : [];
  };
  const turn = (goal, slack) => h => {
    if (grey || chroma(h) < 18) return null;
    const off = Math.abs(hueGap(hue(h), hue(hex)) - goal);
    return off <= slack ? off : null;
  };
  return [
    ...pick('Opposite', turn(180, 40)),
    ...pick('Neighbours', turn(38, 24)),
    ...pick(grey ? 'Strong colours' : 'Three apart', grey ? h => (chroma(h) > 45 ? -chroma(h) : null) : turn(120, 26)),
    ...pick('Neutrals', h => (chroma(h) < 10 ? -Math.abs(lab(h)[0] - me[0]) : null)),
  ];
}

// Sets of spools for a print with `size` colours. Each set starts from another spool.
export function palettes(list, size, seed = 0) {
  const have = list.filter(s => s.status !== 'empty');
  const strong = sortSpools(have.filter(s => chroma(hexes(s)[0]) > 25), 'colour');
  const sets = [];
  const rules = [['Opposite', 180], ['Three apart', 120], ['Neighbours', 40], ['Four apart', 90]];
  rules.forEach(([name, step], r) => {
    if (!strong.length) return;
    const first = strong[(seed * 7 + r * Math.ceil(strong.length / rules.length)) % strong.length];
    const chosen = [first];
    for (let k = 1; k < size; k++) {
      const goal = hue(hexes(first)[0]) + step * (step === 40 ? (k % 2 ? k : -k) : k);
      const neutral = step === 180 && k > 1;
      const ranked = have.filter(s => !chosen.includes(s)).map(s => {
        const hex = hexes(s)[0], c = chroma(hex);
        const apart = Math.min(...chosen.map(o => gapBetween(s, o)));
        if (apart < HARD_TO_TELL) return null;
        const off = neutral ? c * 2 - apart : (c < 20 ? 90 : 0) + hueGap(hue(hex), goal) - apart / 4;
        return [off, s];
      }).filter(Boolean).sort((a, b) => a[0] - b[0]);
      if (!ranked.length) return;
      chosen.push(ranked[0][1]);
    }
    sets.push({ name, spools: chosen });
  });
  return sets;
}

// Colours of the catalogue that are far from everything on the shelf, and from each other.
export function missingColours(list, colours, count = 6) {
  const mine = list.filter(s => s.status !== 'empty').flatMap(hexes).map(lab);
  const plain = colours.filter(c => c.hex.length === 1 && /^PLA (Basic|Matte)$/.test(c.material));
  const points = plain.map(c => ({ ...c, at: lab(c.hex[0]) }))
    .map(c => ({ ...c, gap: Math.min(Infinity, ...mine.map(m => deltaE(m, c.at))) }));
  const chosen = [];
  while (chosen.length < count && points.length) {
    const next = points.reduce((a, b) => (b.gap > a.gap ? b : a));
    if (!(next.gap > 8)) break;
    chosen.push(next);
    points.splice(points.indexOf(next), 1);
    for (const p of points) p.gap = Math.min(p.gap, deltaE(p.at, next.at));
  }
  return chosen;
}

// The main colours of a picture: pixels as [r, g, b] triplets, grouped by likeness.
export function mainColours(pixels, count = 5) {
  const toHex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  const points = pixels.map(rgb => ({ rgb, at: lab(toHex(rgb)) }));
  if (!points.length) return [];
  const far = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  // Start from colours that are far apart, so a small bright area is not lost.
  const centres = [points[Math.floor(points.length / 2)].at];
  while (centres.length < count) {
    const next = points.reduce((best, p) => {
      const d = Math.min(...centres.map(c => far(c, p.at)));
      return d > best.d ? { d, p } : best;
    }, { d: 60, p: null });
    if (!next.p) break;
    centres.push(next.p.at);
  }
  let groups = [];
  for (let round = 0; round < 8; round++) {
    groups = centres.map(() => ({ n: 0, at: [0, 0, 0], rgb: [0, 0, 0] }));
    for (const p of points) {
      let k = 0;
      for (let i = 1; i < centres.length; i++) if (far(centres[i], p.at) < far(centres[k], p.at)) k = i;
      groups[k].n++;
      for (let i = 0; i < 3; i++) { groups[k].at[i] += p.at[i]; groups[k].rgb[i] += p.rgb[i]; }
    }
    groups.forEach((g, i) => { if (g.n) centres[i] = g.at.map(v => v / g.n); });
  }
  return groups.filter(g => g.n > points.length * 0.01).sort((a, b) => b.n - a.n)
    .map(g => ({ hex: toHex(g.rgb.map(v => v / g.n)), share: g.n / points.length }));
}

/* ---------- printers ---------- */

export const PRINTERS = { X1C: 'AMS', A1: 'AMS lite' }; // and what feeds each of them
export const slotName = (printer, slot) => `${printer} slot ${slot}`;

// Whether the place of a spool is one of the four slots of a printer.
export function loadedIn(spool) {
  const found = /^(x1c|a1)\b\D*([1-4])$/i.exec(spool.location.trim());
  return found ? { printer: found[1].toUpperCase(), slot: Number(found[2]) } : null;
}

// The spools in each slot. If two of them claim the same slot, the first one has it.
export function loads(list) {
  const slots = Object.fromEntries(Object.keys(PRINTERS).map(name => [name, [null, null, null, null]]));
  for (const spool of list) {
    const at = spool.status !== 'empty' && loadedIn(spool);
    if (at) slots[at.printer][at.slot - 1] ??= spool;
  }
  return slots;
}
