// Looks for mistakes in data/filaments.csv. Run with: node scripts/check_list.mjs
import { readFileSync } from 'node:fs';
import { readList } from '../js/data.js';

const file = name => readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8');
const { list, problems } = readList(file('filaments.csv'), JSON.parse(file('bambu.json')));
for (const { line, id, text } of problems) {
  const what = id ? `${id}: ${text}` : text;
  // GitHub shows this kind of message next to the line of the file
  console.log(process.env.GITHUB_ACTIONS ? `::error file=data/filaments.csv,line=${line}::${what.replaceAll('%', '%25')}` : `Line ${line}. ${what}`);
}
if (problems.length) process.exit(1);
console.log(`${list.length} spools, no mistakes.`);
