// The same spools as a table. It is also what the page shows when it cannot draw in 3D.
import { isLow, left, share, weighed } from '../data.js';
import { day, h, reel } from '../dom.js';

export function table(app, list) {
  if (!list.length) return h('p', { class: 'nothing' }, 'No spool matches the search.');
  return h('table', {}, h('thead', {}, h('tr', {}, ['Spool', 'Material', 'Left', 'Place', 'State', 'Added'].map(name => h('th', { scope: 'col', class: name.toLowerCase() }, name)))),
    h('tbody', {}, list.map(s => h('tr', { onclick: () => app.openSpool(s.id), class: app.spool === s.id && 'now' },
      h('td', { class: 'spool' }, h('button', { type: 'button', 'data-key': `row-${s.id}` }, reel(s), h('span', { class: 'text' }, h('b', {}, s.colour), h('span', {}, s.id)))),
      h('td', { class: 'material' }, h('b', {}, s.material), h('span', {}, `${s.brand} ${s.code}`)),
      h('td', { class: 'left' }, s.status === 'empty' ? 'Empty' : weighed(s) ? h('span', { class: isLow(s) && 'low' }, `${left(s)} g`) : 'Not weighed',
        h('span', { class: 'meter', style: { '--part': `${share(s) * 100}%`, '--paint': s.hex.split(' ')[0] } })),
      h('td', { class: 'place' }, s.location || 'Shelf'),
      h('td', { class: 'state' }, s.status[0].toUpperCase() + s.status.slice(1)),
      h('td', { class: 'added' }, s.added && day(s.added))))));
}
