const REPO = 'Paururo/filaments';
const LOW = 150; // grams left from which a spool counts as running low
const $ = id => document.getElementById(id);
const form = $('form');
const dialog = $('dialog');

let spools = [];
let catalogue = [];
let editing = null;
let matching = false;

/* ---------- data ---------- */

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter(r => r.length === head.length)
    .map(r => Object.fromEntries(head.map((name, i) => [name, r[i]])));
}

async function loadSpools() {
  // The API has the latest version at once; the copy served with the page can be
  // some minutes behind, and is used when the API is not available.
  if (location.hostname.endsWith('.github.io')) {
    try {
      const reply = await fetch(`https://api.github.com/repos/${REPO}/contents/data/filaments.csv`,
        { headers: { Accept: 'application/vnd.github.raw+json' } });
      if (reply.ok) return parseCSV(await reply.text());
    } catch { /* fall through to the served copy */ }
  }
  const reply = await fetch('data/filaments.csv', { cache: 'no-cache' });
  if (!reply.ok) throw new Error(`filaments.csv: ${reply.status}`);
  return parseCSV(await reply.text());
}

const known = s => s.left_g !== '';
const isLow = s => s.status !== 'empty' && known(s) && Number(s.left_g) <= LOW;

/* ---------- colour ---------- */

function lab(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const distance = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
const nearest = (s, target) => Math.min(...s.hex.split(' ').map(h => distance(h, target)));

function colourKey(s) {
  // Neutrals first, from white to black, then around the colour wheel.
  const [l, a, b] = lab(s.hex.split(' ')[0]);
  if (Math.hypot(a, b) < 9) return [0, -l];
  return [1, (Math.atan2(b, a) * 180 / Math.PI + 360) % 360];
}

/* ---------- drawing ---------- */

function svg(name, attributes, parent) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent?.append(node);
  return node;
}

function drawSpool(s) {
  // The area of the ring is what is left. A spool that was never weighed is drawn full.
  const core = 17, full = 42;
  const share = s.status === 'empty' ? 0
    : known(s) && Number(s.total_g) ? Math.min(1, s.left_g / s.total_g) : 1;
  const outer = Math.sqrt(core ** 2 + share * (full ** 2 - core ** 2));
  const root = svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
  svg('circle', { cx: 50, cy: 50, r: 47, class: 'flange' }, root);
  if (share > 0) {
    const hexes = s.hex.split(' ');
    let paint = hexes[0];
    if (hexes.length > 1) {
      const gradient = svg('linearGradient', { id: `g-${s.id}`, x1: 0, y1: 0, x2: 1, y2: 1 }, root);
      hexes.forEach((hex, i) =>
        svg('stop', { offset: i / (hexes.length - 1), 'stop-color': hex }, gradient));
      paint = `url(#g-${s.id})`;
    }
    svg('circle', { cx: 50, cy: 50, r: outer, fill: paint }, root);
    for (let r = core + 3; r < outer - 1; r += 3) svg('circle', { cx: 50, cy: 50, r, class: 'turn' }, root);
    svg('circle', { cx: 50, cy: 50, r: outer, class: 'edge' }, root);
  }
  svg('circle', { cx: 50, cy: 50, r: core, class: 'flange' }, root);
  svg('circle', { cx: 50, cy: 50, r: 10, class: 'hub' }, root);
  return root;
}

function text(tag, className, content, parent) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content;
  parent.append(node);
}

function card(s) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'spool';
  button.append(drawSpool(s));
  text('span', 'name', s.colour, button);
  text('span', 'what', `${s.brand} ${s.material}`, button);
  text('span', 'where', [s.id, s.code, s.location].filter(Boolean).join(' · '), button);
  const state = { sealed: 'Sealed', open: 'Open', empty: 'Empty' }[s.status];
  const amount = s.status === 'empty' ? 'Empty'
    : known(s) ? `${s.left_g} g left` : `${state}, not weighed`;
  text('span', isLow(s) ? 'left low' : 'left', isLow(s) ? `${amount}, running low` : amount, button);
  if (s.notes) text('span', 'where', s.notes, button);
  button.addEventListener('click', () => openForm(s));
  item.append(button);
  return item;
}

/* ---------- list ---------- */

function visible() {
  const words = $('q').value.toLowerCase().split(/\s+/).filter(Boolean);
  const material = $('material').value, status = $('status').value;
  const list = spools.filter(s => {
    if (material && s.material !== material) return false;
    if (status === '' && s.status === 'empty') return false;
    if (status === 'low' && !isLow(s)) return false;
    if (['sealed', 'open', 'empty'].includes(status) && s.status !== status) return false;
    const all = Object.values(s).join(' ').toLowerCase();
    return words.every(word => all.includes(word));
  });
  const byId = (a, b) => a.id.localeCompare(b.id);
  const left = s => known(s) ? Number(s.left_g) : Infinity;
  const order = {
    id: byId,
    left: (a, b) => (left(a) === left(b) ? 0 : left(a) - left(b)) || byId(a, b),
    material: (a, b) => a.material.localeCompare(b.material) || a.colour.localeCompare(b.colour) || byId(a, b),
    colour: (a, b) => {
      const [x, y] = [colourKey(a), colourKey(b)];
      return x[0] - y[0] || x[1] - y[1] || byId(a, b);
    },
  }[$('sort').value];
  const target = $('target').value;
  return list.sort(matching ? (a, b) => nearest(a, target) - nearest(b, target) || byId(a, b) : order);
}

function render() {
  const list = visible();
  $('shelf').replaceChildren(...list.map(card));
  $('sort').disabled = matching;
  $('unmatch').hidden = !matching;
  if (!spools.length) notice('The shelf is empty', 'Press Add a spool to write down the first one.');
  else if (!list.length) notice('No spool matches', 'Change the search or the filters.');
  else $('notice').hidden = true;
}

function notice(title, detail) {
  $('notice').replaceChildren();
  text('strong', '', title, $('notice'));
  text('span', '', detail, $('notice'));
  $('notice').hidden = false;
}

function summarise() {
  const have = spools.filter(s => s.status !== 'empty');
  const weighed = have.filter(known);
  const kilos = weighed.reduce((sum, s) => sum + Number(s.left_g), 0) / 1000;
  const low = have.filter(isLow).length;
  const parts = [`${have.length} ${have.length === 1 ? 'spool' : 'spools'}`];
  if (weighed.length) parts.push(`${kilos.toFixed(1)} kg left`);
  if (weighed.length < have.length) parts.push(`${have.length - weighed.length} not weighed`);
  if (low) parts.push(`${low} running low`);
  $('summary').textContent = parts.join(', ');
}

/* ---------- form ---------- */

const isBambu = () => /^bambu/i.test(form.brand.value.trim());
const options = (id, values) => $(id).replaceChildren(...[...new Set(values)].map(value => {
  const option = document.createElement('option');
  option.value = value;
  return option;
}));

function fillLists() {
  options('brands', ['Bambu Lab', 'eSUN', 'Overture', 'Polymaker', 'Sunlu', ...spools.map(s => s.brand)]);
  options('materials', isBambu() ? catalogue.map(c => c.material)
    : ['PLA', 'PLA+', 'PLA Matte', 'PLA Silk', 'PETG', 'TPU', 'ABS', 'ASA', ...spools.map(s => s.material)]);
  options('colours', isBambu() ? catalogue.filter(c => c.material === form.material.value).map(c => c.colour) : []);
}

let picked = null; // the catalogue colour in use, which may hold more than one hex

function pickColour() {
  fillLists();
  if (!isBambu()) return;
  const name = form.colour.value.trim().toLowerCase();
  const found = catalogue.find(c => c.material === form.material.value.trim() && c.colour.toLowerCase() === name);
  if (!found) return;
  picked = found.hex.join(' ');
  form.colour.value = found.colour;
  form.code.value = found.code;
  form.hex.value = found.hex[0];
}

function openForm(spool) {
  editing = spool;
  form.reset();
  $('error').hidden = true;
  picked = spool?.hex ?? null;
  if (spool) {
    for (const name of ['brand', 'material', 'colour', 'code', 'status', 'total_g', 'left_g', 'location', 'notes']) {
      form.elements[name].value = spool[name];
    }
    form.hex.value = spool.hex.split(' ')[0];
  }
  $('dialog-title').textContent = spool ? `Spool ${spool.id}` : 'Add a spool';
  $('count-field').hidden = Boolean(spool);
  $('remove').hidden = !spool;
  fillLists();
  dialog.showModal();
}

function send(change, label) {
  const body = `Change written by the filament page.\n\n\`\`\`json\n${JSON.stringify(change, null, 1)}\n\`\`\`\n`;
  const query = new URLSearchParams({ title: `[filament] ${label}`, body });
  window.open(`https://github.com/${REPO}/issues/new?${query}`, '_blank', 'noopener');
  dialog.close();
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const value = name => form.elements[name].value.trim();
  const spool = Object.fromEntries(
    ['brand', 'material', 'colour', 'code', 'status', 'total_g', 'left_g', 'location', 'notes']
      .map(name => [name, value(name)]));
  const hex = form.hex.value.toUpperCase();
  spool.hex = picked && picked.split(' ')[0].toUpperCase() === hex ? picked : hex;
  if (spool.status === 'sealed' && spool.left_g === '') spool.left_g = spool.total_g;
  if (spool.status === 'empty') spool.left_g = '0';
  if (spool.total_g && spool.left_g && Number(spool.left_g) > Number(spool.total_g)) {
    $('error').textContent = 'There cannot be more left than on a full spool.';
    $('error').hidden = false;
    return;
  }
  const name = `${spool.brand} ${spool.material} ${spool.colour}`;
  if (editing) send({ action: 'update', id: editing.id, spool }, `update ${editing.id} ${name}`);
  else send({ action: 'add', count: Number(form.elements.count.value) || 1, spool }, `add ${name}`);
});

$('remove').addEventListener('click', () =>
  send({ action: 'remove', id: editing.id }, `remove ${editing.id} ${editing.brand} ${editing.material} ${editing.colour}`));
$('cancel').addEventListener('click', () => dialog.close());
$('add').addEventListener('click', () => openForm(null));
form.brand.addEventListener('input', fillLists);
form.material.addEventListener('change', pickColour);
form.colour.addEventListener('change', pickColour);
form.brand.addEventListener('change', pickColour);

for (const id of ['q', 'material', 'status', 'sort']) $(id).addEventListener('input', render);
$('target').addEventListener('input', () => { matching = true; render(); });
$('unmatch').addEventListener('click', () => { matching = false; render(); });

/* ---------- start ---------- */

try {
  spools = await loadSpools();
  $('material').replaceChildren(new Option('All', ''),
    ...[...new Set(spools.map(s => s.material))].sort().map(m => new Option(m, m)));
  $('tools').hidden = !spools.length;
  summarise();
  render();
} catch (error) {
  $('summary').textContent = 'The shelf could not be loaded.';
  notice('The shelf could not be loaded', 'Reload the page in a few minutes.');
  console.error(error);
}
try {
  catalogue = await (await fetch('data/bambu_colours.json')).json();
  fillLists();
} catch (error) {
  console.error(error); // the form still works, without the colour suggestions
}
