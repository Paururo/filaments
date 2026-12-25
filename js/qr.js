// Writes a short text as a QR code. Only what the stickers need: bytes, correction
// level M and versions 1 to 6 (up to 106 characters).
const BLOCKS = [null, [10, [16]], [16, [28]], [26, [44]], [18, [32, 32]], [24, [43, 43]], [16, [27, 27, 27, 27]]]; // correction bytes, data bytes of each block

// Arithmetic of the field with 256 elements that the correction bytes use.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11D : 0); }
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correction(data, n) {
  let poly = [1];
  for (let i = 0; i < n; i++) poly = [...poly, 0].map((c, k) => c ^ (k ? times(poly[k - 1], EXP[i]) : 0));
  const rest = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const lead = rest[i]; if (lead) poly.forEach((c, k) => { rest[i + k] ^= times(c, lead); }); }
  return rest.slice(data.length);
}

function codewords(bytes, version) {
  const [n, sizes] = BLOCKS[version], total = sizes.reduce((a, b) => a + b);
  let bits = `0100${bytes.length.toString(2).padStart(8, '0')}${[...bytes].map(b => b.toString(2).padStart(8, '0')).join('')}`;
  bits += '0'.repeat(Math.min(4, total * 8 - bits.length));
  bits += '0'.repeat((8 - (bits.length % 8)) % 8);
  const data = bits.match(/.{8}/g).map(b => parseInt(b, 2));
  for (let i = 0; data.length < total; i++) data.push(i % 2 ? 0x11 : 0xEC);
  const blocks = sizes.map((size, i) => data.slice(sizes.slice(0, i).reduce((a, b) => a + b, 0)).slice(0, size)), extra = blocks.map(b => correction(b, n));
  const mixed = [];
  for (const list of [blocks, extra]) for (let i = 0; i < Math.max(...list.map(b => b.length)); i++) for (const b of list) if (i < b.length) mixed.push(b[i]);
  return mixed;
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

// How hard a pattern is to read, by the four rules of the standard.
function penalty(m) {
  const n = m.length, turned = m.map((_, r) => m.map(row => row[r]));
  let score = 0, dark = 0;
  for (const grid of [m, turned]) for (const row of grid) {
    for (let i = 0; i < n;) { let k = i; while (k < n && row[k] === row[i]) k++; if (k - i >= 5) score += k - i - 2; i = k; }
    const text = row.map(Number).join('');
    for (let i = 0; i + 11 <= n; i++) if (['10111010000', '00001011101'].includes(text.slice(i, i + 11))) score += 40;
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    dark += m[r][c];
    if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) score += 3;
  }
  return score + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
}

// Rows of true (dark) and false.
export function qr(text) {
  const bytes = new TextEncoder().encode(text);
  const version = BLOCKS.findIndex(b => b && bytes.length + 2 <= b[1].reduce((x, y) => x + y));
  if (version < 0) throw new Error('The text is too long for this QR code.');
  const n = 17 + version * 4, grid = Array.from({ length: n }, () => Array(n).fill(null));
  const square = (r, c, size, ring) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (grid[r + y]?.[c + x] !== undefined) grid[r + y][c + x] = ring(Math.max(Math.abs(y - (size - 1) / 2), Math.abs(x - (size - 1) / 2))); };
  for (const [r, c] of [[-1, -1], [-1, n - 8], [n - 8, -1]]) square(r, c, 9, d => d !== 2 && d !== 4);
  if (version > 1) square(n - 9, n - 9, 5, d => d !== 1);
  for (let i = 8; i < n - 8; i++) grid[6][i] = grid[i][6] = i % 2 === 0;
  // places of the format bits, which say the level and the mask
  const first = [...Array(6).keys(), 7, 8].map(i => [8, i]).concat([7, 5, 4, 3, 2, 1, 0].map(i => [i, 8]));
  const second = [...Array(7).keys()].map(i => [n - 1 - i, 8]).concat([...Array(8).keys()].map(i => [8, n - 8 + i]));
  for (const [r, c] of [...first, ...second]) grid[r][c] = false;
  grid[n - 8][8] = true;
  const free = grid.map(row => row.map(cell => cell === null));
  const bits = codewords(bytes, version).flatMap(b => [...b.toString(2).padStart(8, '0')].map(Number));
  let at = 0;
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) {
    if (c === 6) c--;
    for (let i = 0; i < n; i++) for (const x of [c, c - 1]) { const r = up ? n - 1 - i : i; if (free[r][x]) grid[r][x] = bits[at++] === 1; }
  }
  const all = MASKS.map((mask, k) => {
    const m = grid.map((row, r) => row.map((cell, c) => (free[r][c] ? cell !== mask(r, c) : cell)));
    let code = k; // level M is 00
    let rest = code << 10;
    for (let i = 14; i >= 10; i--) if (rest & (1 << i)) rest ^= 0x537 << (i - 10);
    code = ((code << 10) | rest) ^ 0x5412;
    for (const list of [first, second]) list.forEach(([r, c], i) => { m[r][c] = Boolean((code >> (14 - i)) & 1); });
    return m;
  });
  return all.map(m => [penalty(m), m]).reduce((a, b) => (b[0] < a[0] ? b : a))[1];
}

// The code as an SVG picture, one unit for each square.
export function qrPicture(text) {
  const m = qr(text), n = m.length, svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${n} ${n}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', m.flatMap((row, r) => row.map((dark, c) => (dark ? `M${c} ${r}h1v1h-1z` : ''))).join(''));
  svg.append(path);
  return svg;
}
