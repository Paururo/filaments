// The card of one spool: what is left of it, where it is, and what goes well with it.
import { fullName, goesWith, hexes, isLow, left, loadedIn, loads, PRINTERS, slotName, STATUSES, weighed } from '../data.js';
import { button, choice, field, h, iconButton, options, reelButton, refill, threadOf, tint } from '../dom.js';
import { memory } from '../store.js';

const REELS = { 'bambu lab': 250 }; // grams of an empty spool, when it is known

export function spoolCard(app, id) {
  const { store, bambu } = app, node = h('div', { class: 'card' });
  let weighing = false, apart = false, elsewhere = false;
  const spool = () => store.list.find(s => s.id === id);
  const save = (edits, said) => app.changed(store.update([id, edits]), said);

  // An empty spool leaves its printer. If it was a mistake, it comes back as it was.
  let before = null;
  function finish() {
    const s = spool();
    if (s.status === 'empty') return;
    before = s;
    save({ status: 'empty', left_g: '0', ...(loadedIn(s) && { location: '' }) }, `${id} is empty.`);
  }

  function head(s) {
    return tint(h('header', { class: 'paint' },
      h('div', { class: 'row' },
        h('span', { class: 'number' }, s.id),
        h('span', { class: 'gap' }),
        iconButton('Previous spool', 'prev', { onclick: () => app.step(-1), 'data-key': 'prev' }),
        iconButton('Next spool', 'next', { onclick: () => app.step(1), 'data-key': 'next' }),
        iconButton('Close', 'close', { onclick: () => app.closeSpool(), 'data-key': 'close' })),
      h('h2', {}, s.colour),
      h('p', {}, [s.brand, s.material, s.code].filter(Boolean).join(' '))), s);
  }

  /* ---------- what is left ---------- */

  function content(s) {
    const total = Number(s.total_g) || Math.max(1000, left(s)), known = weighed(s) && s.status !== 'empty';
    const grams = s.status === 'empty' ? 0 : known ? left(s) : total;
    const number = h('strong', { class: 'big' }), detail = h('span', {});
    const slider = h('input', { type: 'range', class: 'thread', min: 0, max: total, step: 5, value: grams, 'aria-label': 'Grams left', 'data-key': 'left',
      style: { '--fill': `linear-gradient(90deg, ${[...hexes(s), hexes(s).at(-1)].join(', ')})` },
      oninput: () => { show(Number(slider.value)); app.world?.redraw({ ...s, status: 'open', total_g: String(total), left_g: slider.value }); },
      onchange: () => set(Number(slider.value)) });
    const show = (g, sure = true) => {
      number.textContent = sure ? `${g} g` : 'Not weighed';
      const thread = threadOf(s, bambu, g);
      detail.textContent = !sure ? 'Drag to write down what is left.' : [s.total_g && `of ${s.total_g} g`, thread && `about ${thread} of thread`].filter(Boolean).join(', ');
      slider.style.setProperty('--part', `${g / total * 100}%`);
      slider.setAttribute('aria-valuetext', `${g} grams`);
    };
    show(grams, known || s.status === 'empty');
    return h('section', {},
      h('div', { class: 'amount' }, number, detail),
      slider,
      isLow(s) && h('p', { class: 'low' }, 'Running low'),
      h('div', { class: 'row wrap' },
        button('Weigh it', { name: 'scale', onclick: () => { weighing = true; apart = false; app.world?.weigh(true); draw(); node.querySelector('[data-key=reading]').select(); }, 'data-key': 'weigh' }),
        app.world && !app.list && button(apart ? 'Put together' : 'Take apart', { name: 'apart', onclick: () => { apart = !apart; app.world.openUp(apart); draw(); }, 'data-key': 'apart' })));
  }

  function set(grams) {
    if (grams <= 0) return finish();
    const { status } = spool();
    save({ left_g: String(grams), ...(status !== 'open' && { status: 'open' }), ...(status === 'empty' && before && { location: before.location }) }, `${id} has ${grams} g left.`);
  }

  /* ---------- the scale ---------- */

  function scale(s) {
    const brand = s.brand.toLowerCase(), reels = { ...REELS, ...memory.get('reels', {}) };
    const reading = h('input', { type: 'number', min: 0, max: 99999, inputmode: 'numeric', 'data-key': 'reading', value: weighed(s) && reels[brand] ? left(s) + reels[brand] : '' });
    const empty = h('input', { type: 'number', min: 0, max: 5000, inputmode: 'numeric', 'data-key': 'empty', value: reels[brand] ?? '' });
    const result = h('strong', { class: 'big' }), done = button('Save', { kind: 'main', type: 'submit', 'data-key': 'done' });
    const work = () => {
      const grams = Number(reading.value) - Number(empty.value), good = reading.value !== '' && empty.value !== '' && grams >= 0;
      result.textContent = good ? `${grams} g left` : reading.value !== '' && empty.value !== '' ? 'Lighter than an empty spool' : 'What does the scale say?';
      result.classList.toggle('quiet', !good);
      done.disabled = !good;
      app.world?.showWeight(Number(reading.value) || 0);
      return good ? grams : null;
    };
    const form = h('form', { class: 'weigh', oninput: work, onsubmit: event => {
      event.preventDefault();
      const grams = work();
      if (grams === null) return;
      memory.set('reels', { ...memory.get('reels', {}), [brand]: Number(empty.value) });
      stop();
      const total = Number(spool().total_g);
      if (total && grams > total) save({ left_g: String(grams), total_g: String(grams), status: 'open' }, `${id} has ${grams} g left.`);
      else set(grams);
    } },
    h('div', { class: 'pair' }, field('The scale says (g)', reading), field('Empty spool (g)', empty, `Kept for every ${s.brand} spool.`)),
    result,
    h('div', { class: 'row' }, done, button('Cancel', { onclick: () => { stop(); draw(); } })));
    work();
    return h('section', {}, h('h3', {}, 'Weigh it with the spool'), form);
  }
  const stop = () => { weighing = false; app.world?.weigh(false); };

  /* ---------- place, state and notes ---------- */

  function facts(s) {
    const slots = loads(store.list), taken = s.location, places = [['', 'On the shelf']];
    for (const [printer, feeder] of Object.entries(PRINTERS)) slots[printer].forEach((there, i) => {
      const name = slotName(printer, i + 1);
      places.push([name, `${printer}, ${feeder} slot ${i + 1}${there && there.id !== id ? ` (now ${there.id} ${there.colour})` : ''}`]);
    });
    const listed = places.some(([value]) => value.toLowerCase() === taken.toLowerCase());
    if (!listed) places.splice(1, 0, [taken, taken]);
    places.push(['...', 'Somewhere else']);
    const now = listed ? places.find(([value]) => value.toLowerCase() === taken.toLowerCase())[0] : taken;
    const place = h('select', { 'data-key': 'place', onchange: () => {
      if (place.value === '...') { elsewhere = true; draw(); node.querySelector('[data-key=where]').focus(); return; }
      app.moveTo(id, place.value);
    } }, options(places, elsewhere ? '...' : now));
    const where = elsewhere && h('input', { type: 'text', maxlength: 60, placeholder: 'Dry box, drawer 2', 'data-key': 'where', 'aria-label': 'Place', onchange: event => { elsewhere = false; app.moveTo(id, event.target.value.trim()); } });
    const notes = h('input', { type: 'text', maxlength: 300, value: s.notes, placeholder: 'Nothing yet', 'data-key': 'notes', onchange: () => save({ notes: notes.value.trim() }, 'Note kept.') });
    return h('section', {},
      field('Place', place), where,
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'State'), choice('state', STATUSES.map(v => [v, v[0].toUpperCase() + v.slice(1)]), s.status, value => {
        if (value === 'empty') finish();
        else if (s.status === 'empty') save({ status: value, left_g: value === 'sealed' ? s.total_g : before?.left_g ?? '', ...(before && { location: before.location }) }, `${id} is back.`);
        else save({ status: value }, `${id} is ${value}.`);
      })),
      field('Notes', notes));
  }

  function friends(s) {
    const found = goesWith(s, store.list);
    return found.length > 0 && h('section', {}, h('h3', {}, 'Goes well with'),
      h('div', { class: 'friends' }, found.map(({ name, spools }) => h('div', {}, h('span', { class: 'label' }, name), h('div', { class: 'row tight' }, spools.map(o => reelButton(o, () => app.openSpool(o.id))))))),
      app.world && s.status !== 'empty' && button('Try it with others', { name: 'try', onclick: () => app.go('try', { first: s }), 'data-key': 'try' }));
  }

  function draw() {
    const s = spool();
    if (!s) return;
    refill(node, head(s), h('div', { class: 'body' },
      store.example && h('p', { class: 'note' }, 'This spool is an example. Changes to it are not kept.'),
      weighing ? scale(s) : content(s), facts(s), friends(s),
      h('section', { class: 'row wrap' },
        button('Edit', { name: 'edit', onclick: () => app.edit(id), 'data-key': 'edit' }),
        button('Sticker', { name: 'stickers', onclick: () => app.go('stickers', { only: id }), 'data-key': 'sticker' }),
        button('Remove', { name: 'bin', onclick: () => { const name = `${id} ${fullName(s)}`; app.closeSpool(); app.changed(store.remove(id), `${name} removed.`); }, 'data-key': 'remove' }))));
  }
  draw();
  return { node, title: () => `${id} ${spool()?.colour ?? ''}`, refresh: draw, close() { if (weighing) stop(); } };
}
