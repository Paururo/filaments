// Whether a spool fits in the AMS of each printer, from its three measures.
import { fit, millimetres, PRINTERS, SIZES, SMALL } from '../data.js';
import { h, icon } from '../dom.js';

const MARK = { yes: 'check', no: 'close', maybe: 'ask' };
const TOO = { outer_mm: ['small', 'big'], inner_mm: ['small', 'big'], width_mm: ['narrow', 'wide'] };
const join = list => list.join(', ').replace(/, ([^,]*)$/, ' and $1');

export function spoolFit(app, { spool = null } = {}) {
  // what was typed stays while the page is open, and nowhere else
  const typed = app.typed ??= Object.fromEntries(Object.keys(SIZES).map(name => [name, '']));
  if (spool) for (const name of Object.keys(SIZES)) typed[name] = spool[name];
  const answers = h('div', { class: 'answers' }), wrong = h('p', { class: 'low' }), aloud = h('p', { class: 'hidden', role: 'status' });
  let later = 0;

  // The three measures, without the ones that make no sense.
  function read() {
    const size = {}, odd = [];
    for (const [name, { name: label, usual }] of Object.entries(SIZES)) {
      const mm = millimetres(name, typed[name]);
      size[name] = mm ? String(mm) : '';
      if (Number.isNaN(mm)) odd.push(`The ${label.toLowerCase()} must be in millimetres, like ${usual}.`);
    }
    if (size.outer_mm && Number(size.inner_mm) >= Number(size.outer_mm)) { size.inner_mm = ''; odd.push('The inner diameter must be smaller than the outer one.'); }
    return { size, odd };
  }

  // A line with the part that is allowed, and a dot where the spool is.
  function check({ name, least, most, value, off }) {
    const room = least ? Math.max(8, (most - least) * 0.7) : 8, start = least ? least - room : most - 40;
    const part = mm => `${Math.min(100, Math.max(0, (mm - start) / (most + room - start) * 100))}%`;
    return h('div', { class: `check${off ? ' off' : ''}` },
      h('span', {}, SIZES[name].name),
      h('span', { class: 'track', 'aria-hidden': 'true', style: { '--from': part(least), '--to': part(most) } }, value !== null && h('i', { style: { left: part(value) } })),
      h('span', { class: 'limits' }, least ? `${least} to ${most} mm` : `up to ${most} mm`),
      off !== 0 && h('b', {}, `${Math.abs(off)} mm too ${TOO[name][off > 0 ? 1 : 0]}`));
  }

  const title = ({ printer, verdict }) => ({ yes: 'It fits in the ', no: 'It does not fit in the ', maybe: 'Check it in the ', '': '' }[verdict] + PRINTERS[printer]);

  function answer({ printer, checks, verdict, tight, huge, small, adapter }) {
    const blank = checks.filter(c => c.value === null).map(c => SIZES[c.name].name.toLowerCase());
    const note = verdict === 'no' ? adapter && 'You can print an adapter to fix that.'
      : verdict === '' ? `Type the ${join(blank)}.`
        : huge ? 'Bambu Lab gives no limit for the outer diameter here, but a spool this big may touch the next one.'
          : [small && `Bambu Lab asks for ${SMALL} mm or more. A smaller spool goes in, but the rollers may not turn it well. A printed ring round it fixes that.`,
            tight && 'Only just, so measure it again.'].filter(Boolean).join(' ');
    return h('section', { class: `answer ${verdict}` },
      h('div', { class: 'row' }, h('span', { class: 'mark' }, verdict ? icon(MARK[verdict]) : ''), h('h3', {}, title({ printer, verdict })), h('span', { class: 'gap' }), h('span', { class: 'label' }, printer)),
      checks.map(check), note && h('p', { class: 'hint' }, note));
  }

  function draw(wait = 0) {
    const { size, odd } = read(), found = fit(size);
    answers.replaceChildren(...found.map(answer));
    if (!odd.length) wrong.hidden = true;
    clearTimeout(later); // the rest follows when the typing stops
    later = setTimeout(() => {
      wrong.textContent = odd.join(' ');
      wrong.hidden = !odd.length;
      aloud.textContent = odd.length ? wrong.textContent : found.filter(f => f.verdict).map(title).join('. ');
      app.world?.tryFit(size, Object.fromEntries(found.map(f => [f.printer, f.verdict])));
    }, wait);
  }

  const node = h('div', { class: 'card' }, app.head('AMS fit'), h('div', { class: 'body' },
    h('section', {},
      h('div', { class: 'measures' }, Object.entries(SIZES).map(([name, { name: label, usual }]) => h('label', { class: 'field' },
        h('span', { class: 'label' }, label),
        h('span', { class: 'mm' }, h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: 8, placeholder: String(usual), value: typed[name], 'data-key': name,
          oninput: event => { typed[name] = event.target.value; draw(600); } }))))),
      wrong, aloud),
    answers,
    h('section', {}, h('p', { class: 'hint' }, 'These are the limits of Bambu Lab for the ', fit({}).flatMap(({ printer, source }, i) => [i ? ' and the ' : '', h('a', { href: source }, PRINTERS[printer])]),
      '. They only look at the size. For cardboard spools in the AMS, Bambu Lab recommends an adapter ring.'))));
  draw();
  if (matchMedia('(hover: hover)').matches) requestAnimationFrame(() => node.querySelector('input').focus({ preventScroll: true })); // a phone would open its keyboard
  return { node, title: () => 'AMS fit', close: () => clearTimeout(later) };
}
