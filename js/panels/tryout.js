// Try colours together: the spools go to a printer and a small piece is printed with them.
import { closestPair, HARD_TO_TELL, left, loads, palettes, PRINTERS, slotName, sortSpools, weighed } from '../data.js';
import { button, choice, h, icon, options, reel, reelButton, refill } from '../dom.js';

const PIECES = [['phage', 'Phage'], ['virus', 'Virus'], ['helix', 'DNA'], ['cactus', 'Cactus'], ['vase', 'Vase']];

export function tryout(app, { first = null, printer = null } = {}) {
  const { store, world } = app, node = h('div', { class: 'card' });
  const have = () => store.list.filter(s => s.status !== 'empty'), find = id => have().find(s => s.id === id);
  const plan = app.trial ??= { printer: 'X1C', kind: 'phage', size: 4, ids: [], needs: {}, seed: 0, slot: 0 };

  // The first set of colours: around one spool, what is in the printer, or an idea.
  function fill() {
    const all = have(), size = Math.min(plan.size, all.length), chosen = plan.ids.map(find).filter(Boolean);
    const start = first ? [first] : chosen.length ? chosen : loads(all)[plan.printer].filter(Boolean);
    const ideas = palettes(all, size, plan.seed).flatMap(set => set.spools);
    for (const s of [...ideas, ...sortSpools(all, 'colour')]) {
      if (start.length >= size) break;
      if (!start.includes(s) && start.every(o => closestPair([o, s]).gap > HARD_TO_TELL)) start.push(s);
    }
    for (const s of all) if (start.length < size && !start.includes(s)) start.push(s);
    plan.ids = start.slice(0, size).map(s => s.id);
    plan.slot = Math.min(plan.slot, size - 1);
  }

  const print = (again = false) => world.print({ printer: plan.printer, kind: plan.kind, spools: plan.ids.map(find), again });
  const use = ids => { plan.ids = ids; draw(); print(); };

  function enough(s, i) {
    const need = Number(plan.needs[i]);
    if (!need) return weighed(s) ? `${left(s)} g left` : 'Not weighed';
    if (!weighed(s)) return 'Not weighed, so I cannot tell';
    return left(s) >= need ? `Enough, ${left(s) - need} g will be left` : `${need - left(s)} g short`;
  }

  function slots(spools) {
    const names = world.partNames(plan.kind, spools.length);
    return h('div', { class: 'slots', role: 'radiogroup', 'aria-label': 'Parts of the piece' }, spools.map((s, i) => {
      const need = Number(plan.needs[i]), short = need && weighed(s) && left(s) < need, state = h('span', { class: short ? 'low' : '' }, enough(s, i));
      return h('div', { class: 'slot' },
        h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === plan.slot), 'data-key': `slot-${i}`, onclick: () => { plan.slot = i; draw(); } },
          reel(s), h('span', { class: 'text' }, h('b', {}, `${names[i]}: ${s.colour}`), state)),
        h('label', { class: 'need' }, h('input', { type: 'number', min: 0, max: 9999, inputmode: 'numeric', placeholder: 'g', value: plan.needs[i] ?? '', 'aria-label': `Grams that ${names[i]} needs`, 'data-key': `need-${i}`,
          oninput: event => { plan.needs[i] = event.target.value; const n = Number(event.target.value); state.textContent = enough(s, i); state.className = n && weighed(s) && left(s) < n ? 'low' : ''; } })));
    }));
  }

  function draw() {
    const all = have();
    if (all.length < 2) {
      refill(node, app.head('Try colours'), h('div', { class: 'body' }, h('section', {}, h('p', {}, 'This needs at least two spools on the shelf.'))));
      return;
    }
    const spools = plan.ids.map(find), pair = closestPair(spools), names = world.partNames(plan.kind, spools.length);
    const seated = loads(all)[plan.printer], same = spools.every((s, i) => seated[i]?.id === s.id);
    refill(node, app.head('Try colours'), h('div', { class: 'body' },
      h('section', {},
        choice('printer', Object.entries(PRINTERS).map(([name, feeder]) => [name, `${name} with ${feeder}`]), plan.printer, value => { plan.printer = value; draw(); print(); }),
        choice('piece', PIECES, plan.kind, value => { plan.kind = value; draw(); print(); }),
        choice('size', [2, 3, 4].filter(n => n <= all.length).map(n => [n, `${n} colours`]), spools.length, value => { plan.size = value; fill(); draw(); print(); })),
      h('section', {},
        h('div', { class: 'row' }, h('h3', {}, 'Colours'), h('span', { class: 'gap' }), h('span', { class: 'label' }, 'Needs (g)')),
        slots(spools),
        pair.gap < HARD_TO_TELL && h('p', { class: 'note' }, `${names[pair.at[0]]} and ${names[pair.at[1]].toLowerCase()} are hard to tell apart.`)),
      h('section', {},
        h('h3', {}, `Choose for ${names[plan.slot].toLowerCase()}`),
        h('div', { class: 'grid' }, sortSpools(all, 'colour').map(s => reelButton(s, () => {
          const ids = [...plan.ids], there = ids.indexOf(s.id);
          if (there >= 0) ids[there] = ids[plan.slot]; // they change places
          ids[plan.slot] = s.id;
          use(ids);
        }, { 'aria-pressed': plan.ids[plan.slot] === s.id, 'data-key': `s-${s.id}` })))),
      h('section', {},
        h('h3', {}, 'Ideas from your shelf'),
        h('div', { class: 'ideas' }, palettes(all, spools.length, plan.seed).map((set, i) => h('button', { type: 'button', class: 'idea', 'data-key': `idea-${i}`, onclick: () => use(set.spools.map(s => s.id)) },
          h('span', { class: 'row tight' }, set.spools.map(s => reel(s))), h('span', {}, set.name)))),
        h('div', { class: 'row wrap' }, button('Other ideas', { onclick: () => { plan.seed++; draw(); }, 'data-key': 'more' }),
          button('Print it again', { name: 'try', onclick: () => print(true), 'data-key': 'again' }))),
      h('section', {},
        same ? h('p', { class: 'quiet' }, icon('check'), ` These are the spools in the ${plan.printer}.`)
          : button(`They are in the ${plan.printer} now`, { onclick: () => app.loadPrinter(plan.printer, plan.ids), 'data-key': 'load' }),
        !same && h('p', { class: 'hint' }, `Writes down ${slotName(plan.printer, 1)} to ${spools.length} as the place of these spools.`))));
  }

  if (printer && printer !== plan.printer) { plan.printer = printer; if (!first) plan.ids = loads(have())[printer].filter(Boolean).map(s => s.id); }
  if (plan.ids.some(id => !find(id))) plan.ids = [];
  if (have().length >= 2) { fill(); print(); }
  draw();
  return { node, title: () => 'Try colours', refresh() { if (plan.ids.some(id => !find(id))) { plan.ids = []; if (have().length >= 2) { fill(); print(); } } draw(); } };
}
