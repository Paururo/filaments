// Small helpers to build the page.
import { hexes, inkOn, isLow, left, metres, weighed } from './data.js';

// h('button', { class: 'plain', onclick: f }, 'Text', another)
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'style') for (const [key, v] of Object.entries(value)) node.style.setProperty(key, v);
    else if (name === 'value' || name === 'checked') node[name] = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat(3).filter(child => child !== null && child !== undefined && child !== false));
  return node;
}

const ICONS = {
  shelf: '<path d="M2 9.4h16M2 17.6h16"/><circle cx="6" cy="5.9" r="3.2"/><circle cx="13.6" cy="5.9" r="3.2"/><circle cx="6" cy="14.1" r="3.2"/>',
  map: '<ellipse cx="10" cy="10.6" rx="8" ry="3.6"/><path d="M10 2v16"/><circle cx="4.6" cy="7" r="1.7"/><circle cx="14.6" cy="5" r="1.7"/><circle cx="13.6" cy="15" r="1.7"/>',
  try: '<path d="M3 2.8h14v14.4H3zM3 14h14M10 2.8v3M8.2 5.8h3.6L10 8.2z"/><path d="M7.4 14v-2.6h5.2V14"/>',
  numbers: '<path d="M3.5 17V9.5M8 17V3.5M12.5 17v-5.5M17 17V7"/>',
  stickers: '<path d="M3 3h5.2v5.2H3zM11.8 3H17v5.2h-5.2zM3 11.8h5.2V17H3zM11.8 11.8h2v2h-2zM17 11.8v2.4M12 17h2.2M17 17h.01"/>',
  list: '<path d="M7 4.8h10M7 10h10M7 15.2h10M3.2 4.8h.01M3.2 10h.01M3.2 15.2h.01"/>',
  search: '<circle cx="8.7" cy="8.7" r="5.4"/><path d="m12.8 12.8 4.4 4.4"/>',
  filters: '<path d="M2.5 5.5h9M15.5 5.5h2M2.5 14.5h2M8.5 14.5h9"/><circle cx="13.5" cy="5.5" r="2"/><circle cx="6.5" cy="14.5" r="2"/>',
  sun: '<circle cx="10" cy="10" r="3.5"/><path d="M10 1.6v2M10 16.4v2M1.6 10h2M16.4 10h2M4.1 4.1l1.4 1.4M14.5 14.5l1.4 1.4M15.9 4.1l-1.4 1.4M5.5 14.5l-1.4 1.4"/>',
  moon: '<path d="M16.8 11.9A7.2 7.2 0 0 1 8.1 3.2a7.2 7.2 0 1 0 8.7 8.7z"/>',
  plus: '<path d="M10 3.5v13M3.5 10h13"/>',
  close: '<path d="m4.5 4.5 11 11M15.5 4.5l-11 11"/>',
  prev: '<path d="M12.5 4 6.5 10l6 6"/>',
  next: '<path d="m7.5 4 6 6-6 6"/>',
  scale: '<path d="M3 9h14l-1 8H4zM5 5.6h10M10 5.6V9"/><path d="M7.8 13.2h4.4"/>',
  apart: '<circle cx="4.4" cy="10" r="2.4"/><circle cx="15.6" cy="10" r="2.4"/><path d="M8.6 5.5h2.8v9H8.6z"/>',
  edit: '<path d="m4 16 .8-3.6L13.6 3.6l2.8 2.8L7.6 15.2z"/>',
  bin: '<path d="M3.5 5.5h13M8 5.5v-2h4v2M5.2 5.5l.8 11h8l.8-11"/>',
  photo: '<path d="M2.5 5.5h3.8l1.2-2h5l1.2 2h3.8v11h-15z"/><circle cx="10" cy="10.7" r="3"/>',
  check: '<path d="m3.5 10.5 4.2 4.2 8.8-9.2"/>',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name];
  return svg;
}

export const button = (label, { name, kind = '', ...props } = {}) =>
  h('button', { type: 'button', class: `button ${kind}`.trim(), ...props }, name && icon(name), h('span', {}, label));

export const iconButton = (label, name, props = {}) =>
  h('button', { type: 'button', class: 'round', 'aria-label': label, title: label, ...props }, icon(name));

/* ---------- spools ---------- */

export function paintOf(spool) {
  const list = hexes(spool);
  return list.length > 1 ? `linear-gradient(135deg, ${list.join(', ')})` : list[0];
}

// A colour of the catalogue, written as a spool.
export const asSpool = c => ({ brand: 'Bambu Lab', material: c.material, colour: c.colour, code: c.code, hex: c.hex.join(' ') });

// A small picture of a spool seen from the side.
export const reel = (spool, props = {}) => h('span', { class: 'reel', 'aria-hidden': 'true', ...props, style: { '--paint': paintOf(spool), ...props.style } });

export const reelButton = (spool, onclick, props = {}) => h('button', {
  type: 'button', class: 'pick', onclick, title: `${spool.id ?? ''} ${spool.colour}, ${spool.material}`.trim(),
  'aria-label': `${spool.id ?? ''} ${spool.colour}, ${spool.material}`.trim(), ...props,
}, reel(spool));

// The block of colour on top of a panel, with the ink that reads best on it.
export function tint(node, spool) {
  const list = hexes(spool), middle = list[Math.floor(list.length / 2)], ink = inkOn(list.length > 1 ? middle : list[0]);
  node.style.setProperty('--paint', paintOf(spool));
  node.style.setProperty('--on-paint', ink);
  node.classList.toggle('dark-paint', ink !== '#FFFFFF');
  return node;
}

export const kilos = grams => (grams < 1000 ? `${Math.round(grams)} g` : `${(grams / 1000).toFixed(1)} kg`);
export const length = m => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

export function amount(spool) {
  if (spool.status === 'empty') return 'Empty';
  if (!weighed(spool)) return 'Not weighed';
  return `${left(spool)} g left${isLow(spool) ? ', running low' : ''}`;
}

export const threadOf = (spool, bambu, grams = left(spool)) => {
  const m = metres(grams, spool.material, bambu);
  return m === null ? null : length(m);
};

/* ---------- forms ---------- */

export const field = (label, control, hint) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), control, hint && h('span', { class: 'hint' }, hint));

export const options = (values, chosen) => values.map(v => {
  const [value, text] = Array.isArray(v) ? v : [v, v], option = h('option', { value }, text);
  option.selected = value === chosen;
  return option;
});

// A few choices side by side, of which one is on.
export function choice(name, values, chosen, onchange) {
  return h('div', { class: 'choice', role: 'radiogroup', 'aria-label': name }, values.map(([value, text]) =>
    h('label', {}, h('input', { type: 'radio', name, value, checked: value === chosen, 'data-key': `${name}-${value}`, onchange: () => onchange(value) }), h('span', {}, text))));
}

// Puts new content in a node without losing the place of the keyboard, or how far it was scrolled.
export function refill(node, ...children) {
  const key = node.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const scroller = () => node.querySelector(':scope > .body') ?? node, top = scroller().scrollTop;
  node.replaceChildren(...children.flat().filter(Boolean));
  scroller().scrollTop = top;
  if (key) node.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
