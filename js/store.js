// The list of spools: reading it, changing it and saving the changes on GitHub.
//
// The list lives in data/filaments.csv. A page cannot write there, so changes wait in
// this browser until they are saved. Saving opens a GitHub issue with the changes
// written in it, and .github/workflows/inventory.yml copies them to the file.
import { applyChanges, cleanSpool, EDITABLE, fullName, hasChanges, parseCSV } from './data.js';

export const REPO = 'Paururo/filaments';
const API = `https://api.github.com/repos/${REPO}`;
const LONGEST = 7400; // GitHub refuses longer addresses
const START = '2026-12-25T18:00:00Z'; // what was saved before were tests of the page
const online = location.hostname.endsWith('.github.io');

// What the browser remembers between visits.
export const memory = {
  get(key, otherwise = null) {
    try { return JSON.parse(localStorage.getItem(`filaments.${key}`)) ?? otherwise; } catch { return otherwise; }
  },
  set(key, value) {
    try {
      if (value === null) localStorage.removeItem(`filaments.${key}`);
      else localStorage.setItem(`filaments.${key}`, JSON.stringify(value));
    } catch { /* private window: it lasts as long as the page */ }
  },
};

// The API has the latest version at once, but it only answers 60 times an hour to all the
// computers of a house. The copy served with the page is about a minute behind.
async function read() {
  let reply;
  if (online) {
    reply = await fetch(`${API}/contents/data/filaments.csv`, { headers: { Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' }).catch(() => null);
  }
  if (!reply?.ok) reply = await fetch('data/filaments.csv', { cache: 'no-cache' });
  if (!reply.ok) throw new Error(`filaments.csv: ${reply.status}`);
  return parseCSV(await reply.text());
}

const filled = spool => Object.fromEntries(EDITABLE.filter(name => spool[name] !== '').map(name => [name, spool[name]]));

// Equal spools that are added one after another go as one change with a count.
function squeeze(changes) {
  const list = [];
  for (const change of changes) {
    const last = list.at(-1);
    if (change.action === 'add' && last?.action === 'add' && (last.count ?? 1) < 20
      && JSON.stringify(last.spool) === JSON.stringify(change.spool)) last.count = (last.count ?? 1) + 1;
    else list.push({ ...change });
  }
  return list;
}

const unsqueeze = changes => changes.flatMap(({ count = 1, ...change }) =>
  (change.action === 'add' ? Array.from({ length: count }, () => structuredClone(change)) : [change]));

export function describeChange(change, list) {
  if (change.action === 'add') return `Add ${fullName(change.spool)}`;
  const spool = list.find(s => s.id === change.id);
  const name = spool ? `${change.id} ${spool.colour}` : change.id;
  if (change.action === 'remove') return `Remove ${name}`;
  const { left_g: left, status, location: place, ...rest } = change.spool;
  const parts = [];
  if (status === 'empty') parts.push('empty');
  else {
    if (left !== undefined) parts.push(left === '' ? 'not weighed' : `${left} g left`);
    if (status) parts.push(status);
  }
  if (place !== undefined) parts.push(place || 'back on the shelf');
  parts.push(...Object.keys(rest).map(field => ({ total_g: 'full weight', hex: 'colour' }[field] ?? field)));
  return `${name}: ${parts.join(', ')}`;
}

export function issueAddress(changes) {
  const label = changes.length > 1 ? `${changes.length} changes`
    : `${changes[0].action} ${changes[0].id ?? fullName(changes[0].spool)}`;
  const body = `Changes written by the filament page.\n\n\`\`\`json\n${JSON.stringify({ changes })}\n\`\`\`\n`;
  return `https://github.com/${REPO}/issues/new?${new URLSearchParams({ title: `[filament] ${label}`, body })}`;
}

export class Store extends EventTarget {
  constructor() {
    super();
    this.saved = [];                          // what the file says
    this.sent = memory.get('sent');           // changes on their way to the file
    this.pending = memory.get('pending', []); // changes that were not saved yet
    this.list = [];                           // the file with all the changes on top
    this.drafts = new Map();                  // spools that are only here, by id
    this.example = false;
  }

  async load({ demo = false } = {}) {
    const rows = this.saved = await read();
    this.settle(rows);
    this.work();
    if (demo || !this.list.length) {
      const reply = await fetch('data/example.csv');
      this.example = true;
      this.real = rows;
      this.saved = parseCSV(await reply.text());
      this.work();
    }
    if (this.sent) this.watch();
  }

  // Whether the changes that were sent are in the file by now.
  settle(rows) {
    if (!this.sent || !hasChanges(rows, this.sent.changes, this.sent.before.map(id => ({ id })))) return false;
    this.sent = null;
    memory.set('sent', null);
    return true;
  }

  work() {
    const today = new Date().toISOString().slice(0, 10);
    this.drafts = new Map();
    let list = this.saved;
    const waiting = this.example ? [] : [...(this.sent?.changes ?? []), ...this.pending];
    for (const change of waiting) {
      try {
        const next = applyChanges(list, [change], today);
        if (change.action === 'add' && this.pending.includes(change)) this.drafts.set(next.at(-1).id, change);
        list = next;
      } catch { // the spool is no longer in the file
        this.pending = this.pending.filter(c => c !== change);
      }
    }
    this.list = list;
  }

  changed() {
    memory.set('pending', this.pending.length ? this.pending : null);
    memory.set('sent', this.sent);
    this.work();
    this.dispatchEvent(new Event('change'));
  }

  // A function that takes back everything done after this call.
  marker() {
    const pending = structuredClone(this.pending), { saved, example } = this;
    return () => { Object.assign(this, { pending, saved, example }); this.changed(); };
  }

  add(spool, count = 1) {
    const change = { action: 'add', spool: filled(cleanSpool({ ...spool, id: '', added: '' })) };
    const undo = this.marker();
    if (this.example) { this.example = false; this.saved = this.real; } // the real shelf starts here
    this.pending.push(...unsqueeze([{ ...change, count }]));
    this.changed();
    return { undo, ids: [...this.drafts.keys()].slice(-count) };
  }

  // `edits` is a list of [id, fields to change].
  update(...edits) {
    const undo = this.marker();
    for (const [id, fields] of edits) {
      const next = cleanSpool({ ...this.list.find(s => s.id === id), ...fields });
      const draft = this.drafts.get(id);
      if (this.example) this.saved = this.saved.map(s => (s.id === id ? next : s));
      else if (draft) draft.spool = filled(next);
      else {
        const base = applyChanges(this.saved, this.sent?.changes ?? [], '').find(s => s.id === id);
        const spool = Object.fromEntries(EDITABLE.filter(name => next[name] !== base[name]).map(name => [name, next[name]]));
        const at = this.pending.findIndex(c => c.action === 'update' && c.id === id);
        const change = Object.keys(spool).length ? [{ action: 'update', id, spool }] : [];
        if (at >= 0) this.pending.splice(at, 1, ...change); else this.pending.push(...change);
      }
      this.work();
    }
    this.changed();
    return undo;
  }

  remove(id) {
    const undo = this.marker(), draft = this.drafts.get(id);
    if (this.example) this.saved = this.saved.filter(s => s.id !== id);
    else {
      this.pending = this.pending.filter(c => c !== draft && c.id !== id);
      if (!draft) this.pending.push({ action: 'remove', id });
    }
    this.changed();
    return undo;
  }

  drop(change) {
    const undo = this.marker();
    this.pending = this.pending.filter(c => c !== change);
    this.changed();
    return undo;
  }

  /* ---------- saving on GitHub ---------- */

  // The address of the issue, with as many changes as fit in it.
  issue() {
    for (let n = this.pending.length; n > 0; n--) {
      const changes = squeeze(this.pending.slice(0, n)), address = issueAddress(changes);
      if (address.length <= LONGEST || n === 1) return { n, changes, address };
    }
    return null;
  }

  // Called when the issue was opened in another tab.
  send({ n, changes, address }) {
    this.sent = { changes, address, before: this.saved.map(s => s.id), time: Date.now() };
    this.pending = this.pending.slice(n);
    this.changed();
    this.watch();
  }

  // The changes that were sent go back to the list of pending ones, or are forgotten.
  recall(keep) {
    if (keep) this.pending = [...unsqueeze(this.sent.changes), ...this.pending];
    this.sent = null;
    this.changed();
  }

  // Reads the file from time to time until the changes are there.
  async watch() {
    const mine = this.watching = {}, waits = [6, 6, 7, 8, 10, 12, 15, 20, 30, 40, 60];
    this.late = false;
    for (const seconds of waits) {
      await new Promise(done => setTimeout(done, seconds * 1000));
      if (document.hidden) await new Promise(done => document.addEventListener('visibilitychange', done, { once: true }));
      if (this.watching !== mine || !this.sent) return;
      let rows;
      try { rows = await read(); } catch { continue; }
      if (this.watching !== mine || !this.sent) return;
      if (this.settle(rows)) {
        this.saved = rows;
        this.changed();
        this.dispatchEvent(new Event('saved'));
        return;
      }
    }
    this.late = true;
    this.dispatchEvent(new Event('change'));
  }

  // The latest changes of the file, from the history of the repository.
  async history() {
    const kept = this.told;
    if (kept && Date.now() - kept.time < 5 * 60e3) return kept.list;
    const reply = await fetch(`${API}/commits?path=data/filaments.csv&per_page=12&since=${START}`);
    if (!reply.ok) throw new Error(`history: ${reply.status}`);
    const list = (await reply.json()).map(({ commit }) => ({ date: commit.author.date.slice(0, 10), text: commit.message.split('\n').filter(Boolean) }));
    this.told = { time: Date.now(), list };
    return list;
  }
}
