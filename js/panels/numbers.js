// How much there is, of what, and what changed lately.
import { isLow, left, metres, sortSpools, weighed } from '../data.js';
import { day, h, kilos, length, paintOf, reel } from '../dom.js';
import { REPO } from '../store.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function numbers(app) {
  const { store } = app, count = status => store.list.filter(s => s.status === status).length;
  const have = store.list.filter(s => s.status !== 'empty'), sure = have.filter(weighed), low = sortSpools(have.filter(isLow), 'left');
  const grams = sure.reduce((n, s) => n + left(s), 0), thread = sure.reduce((n, s) => n + (metres(left(s), s.material, store.bambu) ?? 0), 0);

  function bars() {
    const names = [...new Set(sure.map(s => s.material))];
    const rows = names.map(material => { const list = sortSpools(sure.filter(s => s.material === material), 'colour'); return { material, list, grams: list.reduce((n, s) => n + left(s), 0) }; }).sort((a, b) => b.grams - a.grams);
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

  const past = h('div'), say = (...text) => past.replaceChildren(h('p', { class: 'hint' }, ...text));
  async function tell() {
    if (store.example) { say('They start with the first real spool.'); return; }
    say('Loading');
    try {
      const list = await store.history();
      if (!list.length) say('There are none yet.');
      else past.replaceChildren(h('div', { class: 'lines' }, list.map(c => h('a', { class: 'event', href: c.address }, h('time', { datetime: c.date }, day(c.date)), h('span', {}, c.text)))));
    } catch { say('GitHub does not answer now. ', h('a', { href: `${REPO}/commits/main/data/filaments.csv` }, 'See them there')); }
  }

  const node = h('div', { class: 'card' }, app.head('Numbers'), h('div', { class: 'body' },
    h('section', {},
      h('div', { class: 'hero' }, h('strong', {}, kilos(grams)), h('span', {}, `left in ${plural(have.length, 'spool')}`)),
      h('p', {}, `That is about ${length(thread)} of thread. ${[count('open') && `${count('open')} open`, count('sealed') && `${count('sealed')} sealed`, count('empty') && `${count('empty')} empty`].filter(Boolean).join(', ')}.`),
      sure.length < have.length && h('p', { class: 'hint' }, `${plural(have.length - sure.length, 'spool')} not weighed, so not counted.`)),
    sure.length > 0 && h('section', {}, h('h3', {}, 'By material'), bars()),
    h('section', {}, h('h3', {}, 'Running low'), low.length
      ? h('div', { class: 'lines' }, low.map(s => h('button', { type: 'button', class: 'line', onclick: () => app.openSpool(s.id) }, reel(s), h('span', { class: 'text' }, h('b', {}, s.colour), h('span', {}, `${s.id} ${s.material}`)), h('span', { class: 'end' }, `${left(s)} g`))))
      : h('p', { class: 'hint' }, 'No spool is under 150 g.')),
    h('section', {}, h('h3', {}, 'Latest changes'), past,
      h('p', { class: 'hint' }, 'All the data is in ', h('a', { href: `${REPO}/blob/main/data/filaments.csv` }, 'a file on GitHub'), '.'))));
  tell();
  return { node, title: () => 'Numbers' };
}
