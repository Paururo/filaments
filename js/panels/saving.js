// The changes that are only in this browser, and how to save them on GitHub.
import { button, h, iconButton, refill } from '../dom.js';
import { describeChange, REPO } from '../store.js';

export function saving(app) {
  const { store } = app, node = h('div', { class: 'card' });

  function draw() {
    const { pending, sent } = store, issue = !sent && store.issue();
    const names = [...store.saved, ...store.list];
    refill(node, app.head('Changes to save'), h('div', { class: 'body' },
      sent && h('section', {},
        h('h3', {}, store.late ? 'GitHub has not saved them yet' : 'On their way'),
        h('p', {}, store.late ? 'Did you press the green button on GitHub? If you did, look at the issue: it says what went wrong.' : 'Press the green button on GitHub. The changes are saved in less than a minute, and this page will tell you.'),
        h('ul', { class: 'changes' }, sent.changes.map(c => h('li', {}, describeChange(c, names)))),
        h('div', { class: 'row wrap' },
          h('a', { class: `button ${store.late ? 'main' : ''}`, href: sent.address, target: '_blank', rel: 'noopener' }, 'Open GitHub again'),
          store.late && h('a', { class: 'button', href: `https://github.com/${REPO}/issues`, target: '_blank', rel: 'noopener' }, 'See the issues'),
          button('I did not send them', { onclick: () => store.recall(true), 'data-key': 'recall' }))),
      pending.length > 0 && h('section', {},
        sent ? h('h3', {}, 'After that') : h('p', {}, 'They are only in this browser until you save them on GitHub.'),
        h('ul', { class: 'changes' }, pending.map((c, i) => h('li', {}, h('span', {}, describeChange(c, names)), iconButton('Undo this change', 'close', { 'data-key': `drop-${i}`, onclick: () => store.drop(c) }))))),
      issue && h('section', { class: 'end' },
        h('a', { class: 'button main', href: issue.address, target: '_blank', rel: 'noopener', 'data-key': 'save', onclick: () => setTimeout(() => store.send(issue)) }, issue.n === 1 ? 'Save it on GitHub' : `Save ${issue.n} on GitHub`),
        issue.n < pending.length && h('p', { class: 'hint' }, `They do not fit in one go. ${pending.length - issue.n} will be left for later.`),
        h('p', { class: 'hint' }, 'GitHub opens with the changes written. Press the green button there. Only the owner of the shelf can save.')),
      !pending.length && !sent && h('section', {}, h('p', {}, 'Everything is saved.'))));
  }
  draw();
  return { node, title: () => 'Changes to save', refresh: draw };
}
