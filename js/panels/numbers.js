// How much there is, of what, and what changed lately.
import { isLow, left, metres, sortSpools, weighed } from '../data.js';
import { h, kilos, length, paintOf, reel, refill } from '../dom.js';
import { REPO } from '../store.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function numbers(app) {
  const { store, bambu } = app, node = h('div', { class: 'card' });

  function bars(have) {
    const names = [...new Set(have.filter(weighed).map(s => s.material))];
    const rows = names.map(material => { const list = sortSpools(have.filter(s => weighed(s) && s.material === material), 'colour'); return { material, list, grams: list.reduce((n, s) => n + left(s), 0) }; }).sort((a, b) => b.grams - a.grams);
    const most = Math.max(...rows.map(r => r.grams));
    return h('div', { class: 'bars' }, rows.map(({ material, list, grams }) => h('div', { class: 'bar' },
      h('span', { class: 'name' }, material), h('span', { class: 'value' }, kilos(grams)),
      h('div', { class: 'pieces', style: { width: `${Math.max(3, grams / most * 100)}%` } }, list.map(s => h('button', {
        type: 'button', style: { 'flex-grow': Math.max(left(s), 1), '--paint': paintOf(s) }, 'aria-label': `${s.id} ${s.colour}, ${left(s)} g`,
        onclick: () => app.openSpool(s.id),
        onpointerenter: event => app.tip(s, event.currentTarget), onpointerleave: () => app.tip(null),
        onfocus: event => app.tip(s, event.currentTarget), onblur: () => app.tip(null),
      }))))));
  }

  const past = h('div', { class: 'lines' }, h('p', { class: 'hint' }, 'Loading'));
  async function tell() {
    if (store.example) { past.replaceChildren(h('p', { class: 'hint' }, 'The history starts with your first spool.')); return; }
    try {
      const list = (await store.history()).filter(c => /^(Added|Updated|Removed|Save )/.test(c.text[0])).slice(0, 6);
      past.replaceChildren(...(list.length ? list.map(c => h('div', { class: 'event' }, h('time', { datetime: c.date }, new Date(c.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })), h('span', {}, c.text.length > 1 ? c.text.slice(1).join(' ') : c.text[0]))) : [h('p', { class: 'hint' }, 'Nothing was saved yet.')]));
    } catch { past.replaceChildren(h('p', { class: 'hint' }, 'GitHub does not answer now. ', h('a', { href: `https://github.com/${REPO}/commits/main/data/filaments.csv` }, 'See the history there'))); }
  }

  function draw() {
    const have = store.list.filter(s => s.status !== 'empty'), sure = have.filter(weighed), grams = sure.reduce((n, s) => n + left(s), 0);
    const thread = sure.reduce((n, s) => n + (metres(left(s), s.material, bambu) ?? 0), 0), low = sortSpools(have.filter(isLow), 'left');
    const count = status => store.list.filter(s => s.status === status).length;
    refill(node, app.head('Numbers'), h('div', { class: 'body' },
      h('section', {},
        h('div', { class: 'hero' }, h('strong', {}, kilos(grams)), h('span', {}, `left in ${plural(have.length, 'spool')}`)),
        h('p', {}, `That is about ${length(thread)} of thread. ${[count('open') && `${count('open')} open`, count('sealed') && `${count('sealed')} sealed`, count('empty') && `${count('empty')} empty`].filter(Boolean).join(', ')}.`),
        sure.length < have.length && h('p', { class: 'hint' }, `${plural(have.length - sure.length, 'spool')} not weighed, so not counted.`)),
      sure.length > 0 && h('section', {}, h('h3', {}, 'By material'), bars(have)),
      h('section', {}, h('h3', {}, 'Running low'), low.length
        ? h('div', { class: 'lines' }, low.map(s => h('button', { type: 'button', class: 'line', onclick: () => app.openSpool(s.id) }, reel(s), h('span', { class: 'text' }, h('b', {}, s.colour), h('span', {}, `${s.id} ${s.material}`)), h('span', { class: 'end' }, `${left(s)} g`))))
        : h('p', { class: 'hint' }, 'No spool is under 150 g.')),
      h('section', {}, h('h3', {}, 'Latest changes'), past)));
  }
  draw();
  tell();
  return { node, title: () => 'Numbers', refresh: draw };
}
