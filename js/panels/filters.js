// Which spools are shown, and in which order.
import { hexes, HUES, hueName, mainColours } from '../data.js';
import { button, choice, field, h, iconButton, options, refill } from '../dom.js';

export const SORTS = [['colour', 'Colour'], ['id', 'Number'], ['material', 'Material'], ['left', 'Least left'], ['place', 'Place']];
export const STATES = [['', 'On the shelf'], ['low', 'Running low'], ['open', 'Open'], ['sealed', 'Sealed'], ['empty', 'Empty']];
const DOTS = { Red: '#C8362E', Orange: '#F08A2C', Yellow: '#F2CC2F', Green: '#3E9B4F', Teal: '#1E9AA0', Blue: '#2B62C9', Purple: '#7C45B8', Pink: '#EC86B4', Brown: '#855633', Cream: '#EBDDBB', Neutral: '#8C9396' };

export function filters(app) {
  const { store, filter } = app, node = h('div', { class: 'card' });
  let colours = null; // of a photo

  async function photo(file) {
    const picture = await createImageBitmap(file), k = Math.min(1, 96 / Math.max(picture.width, picture.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(picture.width * k)), height: Math.max(1, Math.round(picture.height * k)) });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height), pixels = [];
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) pixels.push([data[i], data[i + 1], data[i + 2]]);
    colours = mainColours(pixels, 6);
    if (colours.length) { filter.target = colours[0].hex; app.filtered(); }
    draw();
  }

  function draw() {
    const set = change => { Object.assign(filter, change); app.filtered(); draw(); };
    const present = new Set(store.list.filter(s => s.status !== 'empty').flatMap(s => hexes(s).map(hueName)));
    const file = h('input', { type: 'file', accept: 'image/*', class: 'hidden', tabindex: -1, onchange: () => file.files[0] && photo(file.files[0]).catch(() => app.toast('This picture could not be read.')) });
    refill(node, app.head('Filters'), h('div', { class: 'body' },
      h('section', {},
        h('span', { class: 'label' }, 'Colour'),
        h('div', { class: 'dots' }, HUES.filter(name => present.has(name)).map(name => h('button', { type: 'button', class: 'dot', 'aria-pressed': String(filter.hue === name), 'data-key': `hue-${name}`, style: { '--paint': DOTS[name] }, onclick: () => set({ hue: filter.hue === name ? '' : name }) }, h('i', {}), name))),
        h('div', { class: 'pair' },
          field('Material', h('select', { 'data-key': 'material', onchange: event => set({ material: event.target.value }) }, options([['', 'All'], ...[...new Set(store.list.map(s => s.material))].sort().map(m => [m, m])], filter.material))),
          field('State', h('select', { 'data-key': 'status', onchange: event => set({ status: event.target.value }) }, options(STATES, filter.status)))),
        field('At least this much left (g)', h('input', { type: 'number', min: 0, max: 99999, inputmode: 'numeric', placeholder: 'What your print needs', value: filter.grams || '', 'data-key': 'grams', oninput: event => { filter.grams = Number(event.target.value) || 0; app.filtered(); } }))),
      h('section', {},
        h('span', { class: 'label' }, 'Closest to a colour'),
        h('div', { class: 'row tight' },
          h('input', { type: 'color', value: filter.target ?? '#5FA8D3', 'aria-label': 'Colour to look for', 'data-key': 'target', oninput: event => { filter.target = event.target.value; app.filtered(); }, onchange: draw }),
          button('From a photo', { name: 'photo', onclick: () => file.click(), 'data-key': 'photo' }), file,
          filter.target && iconButton('Stop looking for a colour', 'close', { onclick: () => { colours = null; set({ target: null }); } })),
        colours && h('div', { class: 'row tight' }, colours.map(({ hex }) => h('button', { type: 'button', class: 'pick', 'aria-label': hex, title: hex, 'aria-pressed': String(filter.target === hex), 'data-key': `photo-${hex}`, onclick: () => set({ target: hex }) }, h('span', { class: 'flat', style: { '--paint': hex } })))),
        h('p', { class: 'hint' }, filter.target ? 'The closest spools come first.' : 'The photo stays on this device.')),
      h('section', {}, h('div', { class: 'field' }, h('span', { class: 'label' }, 'Order'), choice('sort', SORTS, filter.target ? '' : filter.sort, value => set({ sort: value, target: null }))),
        app.filters().length > 0 && button('Clear everything', { onclick: () => { colours = null; app.clearFilters(); draw(); }, 'data-key': 'clear' }))));
  }
  draw();
  return { node, title: () => 'Filters', refresh: draw };
}
