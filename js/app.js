// The page: it joins the list of spools, the 3D scene and the panels.
import { filterSpools, hexes, hueName, isLow, left, loadedIn, loads, slotName, sortSpools, weighed } from './data.js';
import { amount, asSpool, button, h, icon, iconButton, kilos } from './dom.js';
import { memory, Store } from './store.js';
import { spoolCard } from './panels/card.js';
import { filters, STATES } from './panels/filters.js';
import { spoolForm } from './panels/form.js';
import { colourMap } from './panels/map.js';
import { numbers } from './panels/numbers.js';
import { saving } from './panels/saving.js';
import { stickers } from './panels/stickers.js';
import { table } from './panels/table.js';
import { tryout } from './panels/tryout.js';

const $ = id => document.getElementById(id);
const [canvas, page, top, panel, dock, tip, toast, chips] = ['scene', 'page', 'top', 'panel', 'dock', 'tip', 'toast', 'chips'].map($);
const store = new Store(), small = matchMedia('(max-width: 819px)');
const EMPTY = { text: '', material: '', status: '', grams: 0, hue: '', target: null };

const app = {
  store, world: null, bambu: null,
  mode: 'shelf',   // shelf, map, try, numbers or stickers
  list: false,     // whether the shelf is shown as a table
  spool: null,     // the id of the spool that is open
  filter: { ...EMPTY, sort: memory.get('sort', 'colour') },
  open: null,      // the panel on the side
};

/* ---------- which spools are shown ---------- */

function shown() {
  const { filter } = app;
  const found = filterSpools(store.list, filter).filter(s => !filter.hue || hexes(s).some(hex => hueName(hex) === filter.hue));
  return filter.target ? sortSpools(found, 'match', filter.target) : sortSpools(found, filter.sort);
}

app.filters = () => {
  const { text, material, status, grams, hue, target } = app.filter;
  return [text && [`“${text}”`, 'text'], hue && [hue, 'hue'], material && [material, 'material'], status && [STATES.find(([v]) => v === status)[1], 'status'],
    grams && [`At least ${grams} g`, 'grams'], target && [`Closest to ${target.toUpperCase()}`, 'target']].filter(Boolean);
};

app.clearFilters = (...names) => {
  for (const name of names.length ? names : Object.keys(EMPTY)) app.filter[name] = EMPTY[name];
  $('search').value = app.filter.text;
  app.filtered();
};

app.filtered = () => {
  memory.set('sort', app.filter.sort);
  show();
};

function show({ first = false } = {}) {
  const list = shown(), active = app.filters();
  const all = app.filter.status === 'empty' ? list : store.list.filter(s => s.status !== 'empty');
  const seated = Object.values(loads(all)).flat().filter(Boolean).length;
  chips.replaceChildren(...active.map(([text, name]) => h('button', { type: 'button', class: 'chip-off', onclick: () => { app.clearFilters(name); app.open?.refresh?.(); } }, text, icon('close'))),
    ...(active.length && !list.length ? [h('span', { class: 'none' }, 'No spool matches.')] : active.length ? [h('span', { class: 'none' }, list.length === 1 ? '1 spool' : `${list.length} spools`)] : []));
  $('filter').classList.toggle('on', active.some(([, name]) => name !== 'text'));
  summarise();
  measure();
  if (app.world) {
    if (app.mode === 'shelf' && !app.world.held) app.world.insets = insets();
    app.world.setSpools(list, { total: all.length - seated, filtered: active.length > 0, first, all, front: find(app.spool) });
  }
  if (app.list || !app.world) drawTable(list);
}

function drawTable(list = shown()) {
  if (app.mode === 'stickers') return;
  const key = page.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  page.replaceChildren(table(app, list));
  if (key) page.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

function summarise() {
  const have = store.list.filter(s => s.status !== 'empty'), sure = have.filter(weighed), low = have.filter(isLow).length;
  const parts = [`${have.length} ${have.length === 1 ? 'spool' : 'spools'}`];
  if (sure.length) parts.push(`${kilos(sure.reduce((n, s) => n + left(s), 0))} left`);
  if (low) parts.push(`${low} running low`);
  $('summary').textContent = parts.join(', ');
  const { pending, sent, late } = store, count = pending.length;
  $('save').hidden = !count && !sent;
  $('save').classList.toggle('main', !sent || late);
  $('add').classList.toggle('main', $('save').hidden);
  $('save').querySelector('span').textContent = sent && !late ? 'Saving on GitHub' : sent ? 'Not saved yet' : count === 1 ? 'Save 1 change' : `Save ${count} changes`;
  $('example').hidden = !store.example;
}

/* ---------- the panel on the side ---------- */

// Where the bar on top ends, with the messages under it.
const above = () => Math.max(...[top, $('example'), chips].map(node => node.getBoundingClientRect().bottom));
function measure() {
  page.style.setProperty('--head', `${Math.round(above()) + 8}px`);
  page.style.setProperty('--sheet', Math.min(0.92, (page.clientWidth - 36) / 794).toFixed(3)); // an A4 page is 794 px wide
}

// The part of the window that something covers.
function insets(covered = !panel.hidden) {
  const below = innerHeight - dock.getBoundingClientRect().top;
  if (small.matches) return { left: 0, right: 0, top: covered ? 8 : above(), bottom: covered ? innerHeight - panel.getBoundingClientRect().top : below };
  return { left: 0, right: covered ? panel.offsetWidth + 16 : 0, top: above(), bottom: below };
}

app.insets = insets;

function setPanel(next) {
  app.open?.close?.();
  app.open = next;
  panel.hidden = !next;
  document.body.classList.toggle('with-panel', Boolean(next));
  tipOff();
  if (next) {
    panel.replaceChildren(next.node);
    panel.setAttribute('aria-label', next.title());
    panel.querySelector('.body')?.scrollTo(0, 0);
  } else panel.replaceChildren();
  measure();
}

const settle = () => app.world?.setInsets(insets());

app.head = title => h('header', { class: 'plain' }, h('h2', {}, title), iconButton('Close', 'close', { onclick: () => app.closePanel(), 'data-key': 'close' }));

// Closes what is open and goes back to what was behind it.
app.closePanel = () => {
  if (app.mode === 'shelf') { setPanel(null); app.world?.release(); settle(); } else app.go('shelf');
};

/* ---------- modes ---------- */

const MODES = { map: colourMap, try: tryout, numbers, stickers };

app.go = (mode, options = {}) => {
  const { world } = app;
  if (app.spool) { app.spool = null; world?.release(); address(); }
  if (app.mode !== mode && (app.mode === 'map' || app.mode === 'try')) world.toShelf();
  app.mode = mode;
  document.body.dataset.mode = mode;
  for (const b of dock.querySelectorAll('button')) if (b.dataset.mode === mode) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  if (mode === 'shelf') setPanel(null);
  else {
    panel.hidden = false; // the scene needs to know how much room there is
    if (world) world.insets = mode === 'map' || mode === 'try' ? insets(true) : world.insets;
    setPanel(MODES[mode](app, options));
  }
  if (mode === 'stickers') { page.replaceChildren(app.open.page); page.scrollTop = 0; }
  cover();
  if (mode !== 'try') settle();
};

// Shows the table or the sheet of stickers over the scene.
function cover() {
  const on = app.mode === 'stickers' || (app.mode === 'shelf' && (app.list || !app.world));
  page.hidden = !on;
  document.body.classList.toggle('covered', on);
  $('list').setAttribute('aria-pressed', String(app.list));
  measure();
  if (on && app.mode === 'shelf') drawTable();
}

/* ---------- one spool ---------- */

const find = id => store.list.find(s => s.id === id);

function address() {
  const hash = app.spool ? `#${app.spool}` : '';
  if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search);
}

app.openSpool = (id, { again = false } = {}) => {
  const { world } = app;
  if (!find(id) || (app.spool === id && !again && app.open?.id === id)) return;
  if (app.mode === 'try' || app.mode === 'stickers') app.go('shelf');
  if (!shown().some(s => s.id === id)) app.clearFilters(); // a filter was hiding it
  app.spool = id;
  setPanel({ ...spoolCard(app, id), id });
  if (world) world.hold(id, insets());
  address();
  if (!page.hidden) drawTable();
};

app.closeSpool = () => {
  if (!app.spool) return;
  app.spool = null;
  address();
  if (app.mode === 'shelf') setPanel(null); else setPanel(MODES[app.mode](app));
  app.world?.release();
  settle();
  if (!page.hidden) drawTable();
};

app.step = way => {
  const list = shown(), at = list.findIndex(s => s.id === app.spool);
  if (list.length > 1) app.openSpool(list[(at + way + list.length) % list.length].id);
};

app.edit = id => { setPanel(spoolForm(app, { id })); };

app.add = (start = {}) => {
  if (app.spool) { app.spool = null; address(); app.world?.release(); }
  if (app.mode !== 'shelf') app.go('shelf');
  setPanel(spoolForm(app, { start }));
  settle();
};

// Moves a spool to another place. If it is a slot of a printer, the spool that was there goes back.
app.moveTo = (id, place) => {
  const edits = [], slot = loadedIn({ location: place }), there = slot && loads(store.list)[slot.printer][slot.slot - 1];
  if (there && there.id !== id) edits.push([there.id, { location: '' }]);
  edits.push([id, { location: place, ...(slot && find(id).status === 'sealed' && { status: 'open' }) }]);
  app.changed(store.update(...edits), place ? `${id} is in: ${place}.` : `${id} is back on the shelf.`);
};

app.loadPrinter = (printer, ids) => {
  const now = loads(store.list)[printer], edits = now.filter(s => s && !ids.includes(s.id)).map(s => [s.id, { location: '' }]);
  ids.forEach((id, i) => edits.push([id, { location: slotName(printer, i + 1), ...(find(id).status === 'sealed' && { status: 'open' }) }]));
  app.changed(store.update(...edits), `Written down: ${ids.join(', ')} are in the ${printer}.`);
};

/* ---------- small messages ---------- */

let leaving = 0;
app.toast = (text, action = null) => {
  clearTimeout(leaving);
  toast.replaceChildren(h('span', {}, text), ...(action ? [button(action.label, { onclick: () => { toast.classList.remove('on'); action.run(); } })] : []));
  toast.classList.add('on');
  leaving = setTimeout(() => toast.classList.remove('on'), action ? 7000 : 4500);
};

app.changed = (undo, text) => app.toast(text, { label: 'Undo', run: undo });

function tipOff() { tip.classList.remove('on'); }
function tipAt(spool, x, y, way = 'up') {
  tip.replaceChildren(h('b', {}, `${spool.id} ${spool.colour}`), h('span', {}, `${spool.material}, ${amount(spool)}`));
  const w = tip.offsetWidth, tall = tip.offsetHeight, over = y - tall - 10;
  tip.style.translate = `${Math.round(Math.min(innerWidth - w - 8, Math.max(8, x - w / 2)))}px ${Math.round(way === 'up' && over > 4 ? over : y + 14)}px`;
  tip.classList.add('on');
}
app.tip = (spool, node) => {
  if (!spool) { tipOff(); if (app.world && !app.spool) app.world.hover(null); return; }
  const box = node.getBoundingClientRect();
  if (app.world && !app.spool) app.world.nudgeOnly(spool.id);
  tipAt(spool, box.left + box.width / 2, box.top);
};

/* ---------- the 3D scene ---------- */

const say = (title, text, x, y) => {
  tip.replaceChildren(h('b', {}, title), h('span', {}, text));
  tip.style.translate = `${Math.round(Math.min(innerWidth - tip.offsetWidth - 8, x + 16))}px ${Math.round(y + 18)}px`;
  tip.classList.add('on');
};

function picked(what) {
  if (what?.kind === 'outside') {
    if (app.open?.id !== app.spool) return; // the form is open
    if (what.inside) panel.querySelector('[data-key=apart]')?.click(); else app.closeSpool();
  } else if (what?.kind === 'spool') app.openSpool(what.id);
  else if (what?.kind === 'printer') app.go('try', { printer: what.name });
  else if (what?.kind === 'dot') app.add(asSpool(what.colour));
}

function hovered(what) {
  canvas.style.cursor = what ? 'pointer' : '';
  const spool = what?.kind === 'spool' && find(what.id);
  if (spool) tipAt(spool, what.at.x, what.at.y);
  else if (what?.kind === 'printer' && what.page) {
    const there = loads(store.list)[what.name].filter(Boolean).length;
    say(what.name, `${there ? `${there} of 4 slots in use` : 'Nothing loaded'}. Click to try colours.`, ...what.page);
  } else if (what?.kind === 'dot' && what.page) say(what.colour.colour, `${what.colour.material} ${what.colour.code}. Click to add it.`, ...what.page);
  else tipOff();
}

function setLight(night, ms) {
  document.documentElement.toggleAttribute('data-night', night);
  document.querySelector('meta[name=theme-color]').content = night ? '#17211F' : '#8FA79B';
  const label = night ? 'Turn the light on' : 'Turn the light off';
  $('light').replaceChildren(icon(night ? 'sun' : 'moon'));
  $('light').title = label;
  $('light').setAttribute('aria-label', label);
  app.world?.setNight(night, ms);
}

/* ---------- start ---------- */

$('search').addEventListener('input', event => { app.filter.text = event.target.value.trim(); app.filtered(); });
$('tools').addEventListener('submit', event => { event.preventDefault(); $('search').blur(); });
$('filter').addEventListener('click', () => {
  if (app.open?.title() === 'Filters') { app.closePanel(); return; }
  if (app.spool) app.closeSpool();
  setPanel(filters(app));
  settle();
});
$('list').addEventListener('click', () => { app.list = !app.list; if (app.spool) app.closeSpool(); cover(); });
$('light').addEventListener('click', () => { const night = !document.documentElement.hasAttribute('data-night'); memory.set('night', night); setLight(night, 900); });
$('add').addEventListener('click', () => app.add());
$('start').addEventListener('click', () => app.add());
$('save').addEventListener('click', () => { if (app.mode !== 'shelf') app.go('shelf'); else if (app.spool) app.closeSpool(); setPanel(saving(app)); settle(); });
for (const b of dock.querySelectorAll('button')) b.addEventListener('click', () => (app.mode === b.dataset.mode && b.dataset.mode !== 'shelf' && !app.spool ? app.go('shelf') : app.go(b.dataset.mode)));

store.addEventListener('change', () => {
  if (app.spool && !find(app.spool)) app.closeSpool();
  show();
  app.open?.refresh?.();
});
store.addEventListener('saved', () => app.toast('Saved on GitHub.'));

addEventListener('keydown', event => {
  const typing = event.target.closest?.('input, select, textarea');
  if (event.key === 'Escape') {
    if (typing) event.target.blur();
    else if (app.spool && app.open?.id !== app.spool) app.openSpool(app.spool, { again: true });
    else if (app.spool) app.closeSpool();
    else if (!panel.hidden) app.closePanel();
  } else if (!typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
    if (app.spool && event.key === 'ArrowLeft') app.step(-1);
    else if (app.spool && event.key === 'ArrowRight') app.step(1);
    else if (event.key === '/' && app.mode === 'shelf') { event.preventDefault(); $('search').focus(); }
  }
});
addEventListener('hashchange', () => { const id = location.hash.slice(1); if (find(id)) app.openSpool(id); else if (!id) app.closeSpool(); });

function resized() {
  measure();
  if (!app.world) return;
  app.world.resize(app.spool || app.world.draft ? insets(app.mode !== 'shelf') : insets(), insets());
  tipOff();
}

const dark = matchMedia('(prefers-color-scheme: dark)');
setLight(memory.get('night') ?? dark.matches, 0);
dark.addEventListener('change', () => { if (memory.get('night') === null) setLight(dark.matches, 900); });

const query = new URLSearchParams(location.search);
try {
  const [catalogue] = await Promise.all([fetch('data/bambu.json').then(r => r.json()), store.load({ demo: query.has('demo') })]);
  app.bambu = catalogue;
} catch (error) {
  $('summary').textContent = 'The list of spools could not be read. Try again in a few minutes.';
  throw error;
}
summarise();

// Without 3D, or without a connection to the library that draws it, the table does the job.
try {
  if (query.has('list')) throw new Error('The table was asked for.');
  const [{ World }] = await Promise.all([import('./world.js'), ...[500, 600, 700].map(w => document.fonts.load(`${w} 20px "Bricolage Grotesque"`))]);
  app.world = new World(canvas, { bambu: app.bambu, onPick: picked, onHover: hovered });
  app.world.insets = insets();
  app.world.setNight(document.documentElement.hasAttribute('data-night'), 0);
  new ResizeObserver(resized).observe(canvas);
} catch (error) {
  console.warn(error);
  app.world = null;
  document.body.classList.add('flat-page');
  $('list').hidden = true;
  addEventListener('resize', measure);
}
document.body.dataset.mode = 'shelf';
show({ first: true });
cover();
document.body.classList.add('ready');
setTimeout(() => app.world?.warm(), 1500);
if (find(location.hash.slice(1))) setTimeout(() => app.openSpool(location.hash.slice(1)), app.world ? 700 : 0);
if (query.has('debug')) window.app = app;
