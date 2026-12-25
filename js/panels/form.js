// The form to add a spool, or to change what is written about one.
import { ChangeError, cleanSpool, hexes, sortSpools, STATUSES } from '../data.js';
import { button, choice, field, h, iconButton, options, reelButton, refill, tint } from '../dom.js';
import { memory } from '../store.js';

const BRANDS = ['Bambu Lab', 'eSUN', 'Overture', 'Polymaker', 'Prusament', 'Sunlu'];
const MATERIALS = ['PLA', 'PLA+', 'PLA Matte', 'PLA Silk', 'PETG', 'TPU', 'ABS', 'ASA'];
const isBambu = brand => /^bambu/i.test(brand.trim());

export function spoolForm(app, { id = null, start = {} } = {}) {
  const { store, bambu } = app, node = h('form', { class: 'card form', novalidate: true, autocomplete: 'off' });
  const old = id && store.list.find(s => s.id === id), last = memory.get('last', { brand: 'Bambu Lab', material: 'PLA Basic' });
  const now = { brand: last.brand, material: last.material, colour: '', code: '', hex: '', total_g: '1000', left_g: '', status: old ? '' : 'sealed', location: '', notes: '', ...old, ...start, count: 1 };
  let search = '';

  const unique = list => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const input = (name, props = {}) => h('input', { type: 'text', name, value: now[name], 'data-key': name, maxlength: 80, oninput: event => { now[name] = event.target.value; live(); }, ...props });

  // What the page shows while the form is being filled in.
  function live() {
    const ready = /^#[0-9a-f]{6}/i.test(now.hex);
    head.classList.toggle('blank', !ready);
    if (ready) tint(head, now);
    title.textContent = now.colour || (id ? old.colour : 'New spool');
    what.textContent = `${now.brand} ${now.material} ${now.code}`.trim();
    if (!app.world) return;
    const look = { ...now, id: id ?? '', status: 'open', total_g: now.total_g || '1000', left_g: now.status === 'sealed' ? now.total_g : now.left_g };
    if (id) { if (ready) app.world.redraw(look); } else app.world.preview(ready ? look : null, app.insets());
  }

  const title = h('h2', {}), what = h('p', {});
  const head = h('header', { class: 'paint' }, h('div', { class: 'row' }, h('span', { class: 'number' }, id ? `Edit ${id}` : 'Add a spool'), h('span', { class: 'gap' }), iconButton('Close', 'close', { onclick: () => leave() })), title, what);
  const leave = () => (id ? app.openSpool(id, { again: true }) : app.closePanel());

  /* ---------- colours of the catalogue ---------- */

  function swatches() {
    const list = isBambu(now.brand) ? sortSpools(bambu.colours.filter(c => c.material === now.material).map(c => ({ ...c, id: c.code, hex: c.hex.join(' ') })), 'colour') : [];
    if (!list.length) return null;
    const words = search.toLowerCase().split(/\s+/).filter(Boolean), found = list.filter(c => words.every(w => `${c.colour} ${c.code}`.toLowerCase().includes(w)));
    return h('div', { class: 'field' }, h('span', { class: 'label' }, `Colours of ${now.material}`),
      list.length > 14 && h('input', { type: 'search', placeholder: 'Name or code', value: search, 'data-key': 'find', 'aria-label': 'Find a colour', oninput: event => { search = event.target.value; draw(); } }),
      h('div', { class: 'grid' }, found.map(c => reelButton({ ...c, id: '' }, () => {
        Object.assign(now, { colour: c.colour, code: c.code, hex: c.hex });
        draw(); live();
      }, { 'aria-pressed': c.colour === now.colour && c.hex === now.hex.toUpperCase(), 'data-key': `c-${c.code}-${c.colour}` }))));
  }

  function colours() {
    const list = now.hex ? hexes(now) : ['#C8C8C8'];
    const set = next => { now.hex = next.map(v => v.toUpperCase()).join(' '); live(); };
    return h('div', { class: 'field' }, h('span', { class: 'label' }, list.length > 1 ? 'Colours, in order' : 'Colour on the screen'),
      h('div', { class: 'row tight' },
        list.map((hex, i) => h('input', { type: 'color', value: hex, 'aria-label': `Colour ${i + 1}`, 'data-key': `hex-${i}`, oninput: event => { const next = now.hex ? hexes(now) : list; next[i] = event.target.value; set(next); } })),
        list.length < 4 && iconButton('One more colour', 'plus', { onclick: () => { set([...list, list.at(-1)]); draw(); } }),
        list.length > 1 && button('One less', { onclick: () => { set(list.slice(0, -1)); draw(); } })));
  }

  /* ---------- the form ---------- */

  const list = (name, values) => h('datalist', { id: `list-${name}` }, options(values));
  const wrong = h('p', { class: 'wrong', role: 'alert', hidden: true });

  function draw() {
    const mine = isBambu(now.brand);
    refill(body,
      h('section', {},
        h('div', { class: 'pair' },
          field('Brand', input('brand', { list: 'list-brand', onchange: draw })),
          field('Material', mine
            ? h('select', { name: 'material', 'data-key': 'material', onchange: event => { now.material = event.target.value; search = ''; if (!id) Object.assign(now, { colour: '', code: '', hex: '' }); draw(); live(); } },
              options(unique([...bambu.colours.map(c => c.material), now.material]), now.material))
            : input('material', { list: 'list-material' }))),
        list('brand', unique([...BRANDS, ...store.list.map(s => s.brand)])),
        list('material', unique([...MATERIALS, ...store.list.map(s => s.material)])),
        swatches(),
        h('div', { class: 'pair' }, field('Name of the colour', input('colour')), field('Code', input('code', { placeholder: 'Optional' }))),
        colours()),
      h('section', {},
        h('div', { class: 'field' }, h('span', { class: 'label' }, 'State'), choice('status', STATUSES.map(v => [v, v[0].toUpperCase() + v.slice(1)]), now.status, value => { now.status = value; draw(); live(); })),
        h('div', { class: 'pair' },
          field('Full spool (g)', input('total_g', { type: 'number', min: 0, max: 99999, inputmode: 'numeric' })),
          now.status === 'open' && field('Left (g)', input('left_g', { type: 'number', min: 0, max: 99999, inputmode: 'numeric', placeholder: 'Not weighed' }))),
        h('div', { class: 'pair' },
          field('Place', input('location', { list: 'list-place', placeholder: 'On the shelf' })),
          !id && field('Equal spools', h('input', { type: 'number', min: 1, max: 20, value: now.count, 'data-key': 'count', oninput: event => { now.count = Number(event.target.value); } }))),
        list('place', unique(store.list.map(s => s.location))),
        field('Notes', input('notes', { maxlength: 300 }))),
      h('section', { class: 'end' }, wrong,
        h('div', { class: 'row' }, button(id ? 'Keep the changes' : 'Add to the shelf', { kind: 'main', type: 'submit', 'data-key': 'add' }), button(id ? 'Cancel' : 'Done', { onclick: leave }))));
  }
  const body = h('div', { class: 'body' });

  node.addEventListener('submit', event => {
    event.preventDefault();
    const spool = { ...now, left_g: now.status === 'sealed' ? now.total_g : now.left_g };
    try {
      if (!now.brand.trim()) throw new ChangeError('Which brand is it?');
      if (!now.material.trim()) throw new ChangeError('Which material is it?');
      if (!now.colour.trim()) throw new ChangeError(isBambu(now.brand) ? 'Choose a colour, or write its name.' : 'Write the name of the colour.');
      if (!now.hex) throw new ChangeError('Choose how the colour looks on the screen.');
      if (!id && !(now.count >= 1 && now.count <= 20)) throw new ChangeError('Add between 1 and 20 equal spools.');
      if (Number(spool.left_g) > Number(spool.total_g) && spool.total_g) throw new ChangeError('There is more left than on a full spool.');
      cleanSpool({ ...spool, id: '', added: '' });
    } catch (error) {
      if (!(error instanceof ChangeError)) throw error;
      wrong.textContent = error.message;
      wrong.hidden = false;
      return;
    }
    wrong.hidden = true;
    delete spool.count;
    memory.set('last', { brand: now.brand.trim(), material: now.material.trim() });
    if (id) {
      const { id: _, added, ...edits } = spool;
      const undo = store.update([id, edits]);
      app.openSpool(id, { again: true });
      app.changed(undo, `${id} changed.`);
      return;
    }
    app.world?.preview(null);
    const { undo, ids } = store.add(spool, now.count);
    app.changed(undo, ids.length > 1 ? `${ids[0]} to ${ids.at(-1)} are on the shelf.` : `${ids[0]} ${spool.colour} is on the shelf.`);
    Object.assign(now, { colour: '', code: '', hex: '', notes: '', count: 1 });
    draw();
    live();
  });

  node.append(head, body);
  draw();
  queueMicrotask(live);
  return { node, title: () => (id ? `Edit ${id}` : 'Add a spool'), close() { if (!id) app.world?.preview(null); } };
}
