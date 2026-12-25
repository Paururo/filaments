// Stickers with a QR code that opens the card of a spool. They fit A4 sheets of labels.
import { hexes } from '../data.js';
import { button, choice, field, h, options, paintOf, refill } from '../dom.js';
import { memory } from '../store.js';
import { qrPicture } from '../qr.js';

// Sizes in millimetres: label, first label from the corner of the page, and step.
const SHEETS = {
  medium: { name: '21 on a page, 63.5 × 38.1 mm', across: 3, down: 7, w: 63.5, h: 38.1, x: 7.2, y: 15.1, sx: 66.04, sy: 38.1 },
  small: { name: '65 on a page, 38.1 × 21.2 mm', across: 5, down: 13, w: 38.1, h: 21.2, x: 4.7, y: 10.7, sx: 40.64, sy: 21.2 },
};
const HOME = 'https://paururo.github.io/filaments/';

export function stickers(app, { only = null } = {}) {
  const { store } = app, node = h('div', { class: 'card' }), page = h('div', { class: 'sheets' });
  const set = app.sheet ??= { size: 'medium', which: 'all', skip: 0, out: new Set(), printed: new Set(memory.get('stickers', [])) };
  if (only) { set.which = 'one'; set.one = only; } else if (set.which === 'one') set.which = 'all';

  function chosen() {
    const have = store.list.filter(s => s.status !== 'empty' && !set.out.has(s.id));
    if (set.which === 'one') return store.list.filter(s => s.id === set.one);
    return set.which === 'new' ? have.filter(s => !set.printed.has(s.id)) : have;
  }

  function sticker(s, sheet, place) {
    const col = place % sheet.across, row = Math.floor(place / sheet.across) % sheet.down;
    const mm = v => `${v.toFixed(2)}mm`;
    return h('button', { type: 'button', class: `sticker ${set.size}`, title: 'Leave it out', 'aria-label': `${s.id} ${s.colour}, leave it out`,
      style: { left: mm(sheet.x + col * sheet.sx), top: mm(sheet.y + row * sheet.sy), width: mm(sheet.w), height: mm(sheet.h) },
      onclick: () => { if (set.which !== 'one') { set.out.add(s.id); draw(); } } },
    h('span', { class: 'chip', style: { '--paint': paintOf(s) } }),
    h('span', { class: 'words' }, h('b', {}, s.id), h('span', { class: 'colour' }, s.colour), h('span', {}, s.material), h('span', {}, s.brand), set.size === 'medium' && h('span', {}, [s.code, hexes(s).length === 1 && s.hex].filter(Boolean).join(' '))),
    qrPicture(`${HOME}#${s.id}`));
  }

  function draw() {
    const list = chosen(), sheet = SHEETS[set.size], each = sheet.across * sheet.down, skip = Math.min(Math.max(0, set.skip), each - 1);
    const pages = Math.max(1, Math.ceil((list.length + skip) / each));
    page.replaceChildren(...Array.from({ length: pages }, (_, p) => h('div', { class: 'paper' }, h('div', { class: 'sheet' }, list.map((s, i) => [s, i + skip]).filter(([, at]) => Math.floor(at / each) === p).map(([s, at]) => sticker(s, sheet, at))))));
    refill(node, app.head('Stickers'), h('div', { class: 'body' },
      h('section', {},
        h('p', {}, 'Print them, stick each one on its spool, and point the camera of the phone at the code to open its card.'),
        field('Labels', h('select', { 'data-key': 'size', onchange: event => { set.size = event.target.value; set.skip = 0; draw(); } }, options(Object.entries(SHEETS).map(([key, s]) => [key, s.name]), set.size))),
        h('div', { class: 'field' }, h('span', { class: 'label' }, 'Which ones'),
          choice('which', [['all', 'All'], ['new', 'Not printed yet'], ...(set.one ? [['one', `Only ${set.one}`]] : [])], set.which, value => { set.which = value; draw(); })),
        field('Labels already used on the first page', h('input', { type: 'number', min: 0, max: each - 1, value: skip, 'data-key': 'skip', onchange: event => { set.skip = Number(event.target.value) || 0; draw(); } })),
        set.which !== 'one' && h('p', { class: 'hint' }, 'Click on a sticker to leave it out.', set.out.size > 0 && ` ${set.out.size} left out.`),
        set.out.size > 0 && set.which !== 'one' && button('Bring them back', { onclick: () => { set.out.clear(); draw(); }, 'data-key': 'back' })),
      h('section', { class: 'end' },
        button(list.length === 1 ? 'Print 1 sticker' : `Print ${list.length} stickers`, { kind: 'main', disabled: !list.length, 'data-key': 'print', onclick: () => {
          addEventListener('afterprint', () => { for (const s of list) set.printed.add(s.id); memory.set('stickers', [...set.printed]); }, { once: true });
          print();
        } }),
        h('p', { class: 'hint' }, 'In the print window choose A4 and a scale of 100%.'))));
  }
  draw();
  return { node, page, title: () => 'Stickers', refresh: draw };
}
