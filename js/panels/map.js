// The colour map: alike colours are close together.
import { colourGap, hexes, missingColours, nearest } from '../data.js';
import { asSpool, h, reel, reelButton } from '../dom.js';

export function colourMap(app) {
  const { store, world } = app, { colours } = store.bambu, have = store.list.filter(s => s.status !== 'empty');

  // Colours that Bambu Lab sells as plain PLA and that are not on the shelf.
  const others = () => colours.filter(c => c.hex.length === 1 && /^PLA (Basic|Matte)$/.test(c.material) && have.every(s => nearest(s, c.hex[0]) > 2));

  function twins() {
    const list = have.filter(s => hexes(s).length === 1), found = [];
    list.forEach((a, i) => list.slice(i + 1).forEach(b => { const gap = colourGap(a.hex, b.hex); if (gap < 7) found.push({ gap, a, b }); }));
    return found.sort((x, y) => x.gap - y.gap).slice(0, 5);
  }

  const pairs = twins(), missing = missingColours(store.list, colours, 6);
  const node = h('div', { class: 'card' }, app.head('Colour map'), h('div', { class: 'body' },
    h('section', {},
      h('p', {}, 'Colours that look alike are close together. The hue goes round, strong colours are outside, and light ones are on top. Drag to turn it.'),
      h('label', { class: 'tick' }, h('input', { type: 'checkbox', 'data-key': 'dots', onchange: event => { world.drawMap(event.target.checked ? others() : []); world.pose(); } }), 'Show the Bambu Lab colours I do not have')),
    missing.length > 0 && h('section', {}, h('h3', {}, 'Farthest from what I have'),
      h('p', { class: 'hint' }, 'PLA Basic and PLA Matte colours that would add something new.'),
      h('div', { class: 'lines' }, missing.map(c => h('div', { class: 'line' }, reel(asSpool(c)), h('span', { class: 'text' }, h('b', {}, c.colour), h('span', {}, `${c.material} ${c.code}`)))))),
    pairs.length > 0 && h('section', {}, h('h3', {}, 'Almost the same'),
      h('div', { class: 'lines' }, pairs.map(({ a, b }) => h('div', { class: 'line' }, reelButton(a, () => app.openSpool(a.id)), reelButton(b, () => app.openSpool(b.id)),
        h('span', { class: 'text' }, h('b', {}, `${a.id} and ${b.id}`), h('span', {}, `${a.colour}, ${b.colour}`))))))));
  world.showMap(true);
  return { node, title: () => 'Colour map' };
}
