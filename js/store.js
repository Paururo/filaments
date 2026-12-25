// The list of spools. It lives in data/filaments.csv, and the page only reads it: a commit is
// the one way to change it.
import { readList } from './data.js';

export const REPO = 'https://github.com/Paururo/filaments';
const API = 'https://api.github.com/repos/Paururo/filaments';
const START = '2026-12-25T18:00:00Z'; // what was saved before were tests of the page
const online = location.hostname.endsWith('.github.io');

// What the browser remembers between visits.
export const memory = {
  get(key, otherwise = null) {
    try { return JSON.parse(localStorage.getItem(`filaments.${key}`)) ?? otherwise; } catch { return otherwise; }
  },
  set(key, value) {
    try { localStorage.setItem(`filaments.${key}`, JSON.stringify(value)); } catch { /* private window: it lasts as long as the page */ }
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
  return reply.text();
}

export class Store {
  list = [];
  example = false; // whether these are the invented spools, shown while the real list is empty

  async load({ demo = false } = {}) {
    const [text, bambu] = await Promise.all([read(), fetch('data/bambu.json').then(reply => reply.json())]);
    this.bambu = bambu;
    const { list, problems } = readList(text, bambu);
    for (const { line, text: what } of problems) console.warn(`filaments.csv, line ${line}: ${what}`);
    this.list = list;
    if (!demo && list.length) return;
    this.example = true;
    this.list = readList(await (await fetch('data/example.csv')).text(), bambu).list;
  }

  // The latest commits that changed the list.
  async history() {
    if (this.told) return this.told;
    const reply = await fetch(`${API}/commits?path=data/filaments.csv&per_page=6&since=${START}`);
    if (!reply.ok) throw new Error(`history: ${reply.status}`);
    this.told = (await reply.json()).map(({ commit, html_url: address }) => ({ date: commit.author.date.slice(0, 10), text: commit.message.split('\n')[0], address }));
    return this.told;
  }
}
