// The colour map: alike colours are close together.
import { colourGap, hexes, missingColours, nearest } from '../data.js';
import { asSpool, h, reel, reelButton, refill } from '../dom.js';

export function colourMap(app) {
  const { store, bambu, world } = app, node = h('div', { class: 'card' });
  const have = () => store.list.filter(s => s.status !== 'empty');
  let more = false;

  // Colours that Bambu Lab sells as plain PLA and that are not on the shelf.
  const others = () => bambu.colours.filter(c => c.hex.length === 1 && /^PLA (Basic|Matte)$/.test(c.material) && have().every(s => nearest(s, c.hex[0]) > 2));

  function twins() {
    const list = have().filter(s => hexes(s).length === 1), found = [];
    list.forEach((a, i) => list.slice(i + 1).forEach(b => { const gap = colourGap(a.hex, b.hex); if (gap < 7) found.push({ gap, a, b }); }));
    return found.sort((x, y) => x.gap - y.gap).slice(0, 5);
  }

  function draw() {
    const pairs = twins(), missing = missingColours(store.list, bambu.colours, 6);
    refill(node, app.head('Colour map'), h('div', { class: 'body' },
      h('section', {},
        h('p', {}, 'Colours that look alike are close together. The hue goes round, strong colours are outside, and light ones are on top. Drag to turn it.'),
        h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: more, 'data-key': 'dots', onchange: event => { more = event.target.checked; world.drawMap(more ? others() : []); world.pose(); } }), 'Show the Bambu Lab colours I do not have')),
      missing.length > 0 && h('section', {}, h('h3', {}, 'Farthest from what you have'),
        h('p', { class: 'hint' }, 'PLA Basic and PLA Matte colours that would add something new.'),
        h('div', { class: 'lines' }, missing.map(c => h('button', { type: 'button', class: 'line', onclick: () => app.add(asSpool(c)) },
          reel(asSpool(c)), h('span', { class: 'text' }, h('b', {}, c.colour), h('span', {}, `${c.material} ${c.code}`)))))),
      pairs.length > 0 && h('section', {}, h('h3', {}, 'Almost the same'),
        h('div', { class: 'lines' }, pairs.map(({ a, b }) => h('div', { class: 'line' }, reelButton(a, () => app.openSpool(a.id)), reelButton(b, () => app.openSpool(b.id)),
          h('span', { class: 'text' }, h('b', {}, `${a.id} and ${b.id}`), h('span', {}, `${a.colour}, ${b.colour}`))))))));
  }
  draw();
  world.showMap(true);
  return { node, title: () => 'Colour map', refresh: draw };
}
