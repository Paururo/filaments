// The card of one spool: what is left of it, where it is, and what goes well with it.
import { fit, goesWith, hexes, isLow, left, loadedIn, PRINTERS, weighed } from '../data.js';
import { button, day, h, icon, iconButton, reelButton, threadOf, tint } from '../dom.js';

export function spoolCard(app, id) {
  const { store, world } = app, s = store.list.find(o => o.id === id);

  const head = tint(h('header', { class: 'paint' },
    h('div', { class: 'row' },
      h('span', { class: 'number' }, s.id),
      h('span', { class: 'gap' }),
      iconButton('Previous spool', 'prev', { onclick: () => app.step(-1), 'data-key': 'prev' }),
      iconButton('Next spool', 'next', { onclick: () => app.step(1), 'data-key': 'next' }),
      iconButton('Close', 'close', { onclick: () => app.closeSpool(), 'data-key': 'close' })),
    h('h2', {}, s.colour),
    h('p', {}, [s.brand, s.material, s.code].filter(Boolean).join(' '))), s);

  function amount() {
    const known = weighed(s), grams = left(s), total = Number(s.total_g), thread = known && grams > 0 && threadOf(s, store.bambu);
    const more = known ? [total && `of ${total} g`, thread && `about ${thread} of thread`] : [total && `A full spool has ${total} g`];
    return h('section', {},
      h('div', { class: 'amount' }, h('strong', { class: 'big' }, known ? `${grams} g` : 'Not weighed'), h('span', {}, more.filter(Boolean).join(', '))),
      known && total > 0 && h('div', { class: 'thread', style: { '--part': `${Math.min(100, grams / total * 100)}%`, '--fill': `linear-gradient(90deg, ${[...hexes(s), hexes(s).at(-1)].join(', ')})` } }),
      isLow(s) && h('p', { class: 'low' }, 'Running low'),
      world && !app.list && takeApart());
  }

  function takeApart() {
    let apart = false;
    const node = button('Take apart', { name: 'apart', 'data-key': 'apart', onclick: () => {
      apart = !apart;
      world.openUp(apart);
      node.lastChild.textContent = apart ? 'Put together' : 'Take apart';
    } });
    return node;
  }

  // Its measures, and in which AMS it fits.
  const size = [[s.outer_mm, 'outside'], [s.inner_mm, 'inside'], [s.width_mm, 'wide']].filter(([mm]) => mm).map(([mm, where]) => `${mm}\u00a0mm\u00a0${where}`).join(', ');
  function fits() {
    const known = fit(s).filter(f => f.verdict === 'yes' || f.verdict === 'no');
    return known.length > 0 && known.map(({ printer, verdict }) => h('span', { class: `fits ${verdict}` }, icon(verdict === 'yes' ? 'check' : 'close'), h('span', { class: 'hidden' }, verdict === 'yes' ? 'yes, ' : 'no, '), PRINTERS[printer]));
  }

  function facts() {
    const slot = loadedIn(s);
    return h('section', {}, h('dl', { class: 'facts' }, [
      ['State', s.status[0].toUpperCase() + s.status.slice(1)],
      ['Place', slot ? `${slot.printer}, ${PRINTERS[slot.printer]} slot ${slot.slot}` : s.location || (s.status !== 'empty' && 'On the shelf')],
      ['Colour', hexes(s).join(' ')],
      ['Size', size],
      ['Fits in', size && fits()],
      ['Added', s.added && day(s.added)],
      ['Notes', s.notes && s.notes.split(/(https:\/\/\S+)/).map((part, i) => (i % 2 ? h('a', { href: part }, part.replace(/^https:\/\/(www\.)?/, '')) : part))],
    ].filter(([, value]) => value).map(([name, value]) => h('div', {}, h('dt', {}, name), h('dd', {}, value)))),
      size && button('See the limits', { name: 'fit', onclick: () => app.go('fit', { spool: s }), 'data-key': 'fit' }));
  }

  function friends() {
    const found = goesWith(s, store.list);
    return found.length > 0 && h('section', {}, h('h3', {}, 'Goes well with'),
      h('div', { class: 'friends' }, found.map(({ name, spools }) => h('div', {}, h('span', { class: 'label' }, name), h('div', { class: 'row tight' }, spools.map(o => reelButton(o, () => app.openSpool(o.id))))))),
      world && s.status !== 'empty' && button('Try it with others', { name: 'try', onclick: () => app.go('try', { first: s }), 'data-key': 'try' }));
  }

  const node = h('div', { class: 'card' }, head, h('div', { class: 'body' },
    store.example && h('p', { class: 'note' }, 'This spool is an example.'),
    amount(), facts(), friends(),
    h('section', {}, button('Sticker', { name: 'stickers', onclick: () => app.go('stickers', { only: id }), 'data-key': 'sticker' }))));
  return { node, title: () => `${id} ${s.colour}` };
}
