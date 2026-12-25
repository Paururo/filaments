// The spools: the plastic reel and the wound thread, with the look of each material.
// One unit is 10 cm, so a spool is 2 units across.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Bag } from './bag.js';
import { finish, hexes, share, SIZES } from './data.js';
import { canvasTexture, flakes, grainNormals, kraft, noise, TURNS, windingColours, windingNormals, rng } from './textures.js';

const WALL = 0.045; // how thick each side is
// The shape of a spool from its measures in millimetres, with the usual one for those that are
// blank. `core` is where the thread starts, `full` where it ends, and `coil` how wide it is.
export function shapeOf(size, most = {}) {
  const [outer, inner, wide] = Object.entries(SIZES).map(([name, { usual }]) => Number(size[name]) || usual);
  const shrink = Math.min(1, (most.radius ?? Infinity) / (outer / 200), (most.width ?? Infinity) / (wide / 100));
  const radius = outer / 200 * shrink, hole = Math.min(inner / 200 * shrink, radius * 0.8), width = wide / 100 * shrink, core = Math.max(radius * (most.core ?? 0.42), hole + 0.04);
  return { radius, hole, core, width, full: Math.max(core, radius - 0.075), coil: width - WALL * 2 - 0.012, key: [radius, hole, width, core].map(v => v.toFixed(4)).join(' ') };
}
// The same, for a place on the shelf: a bigger one is drawn smaller, so that it goes between two boards.
export const shelfShape = spool => shapeOf(spool, { radius: spool.status === 'sealed' ? 1.03 : 1.1, width: 0.85, core: DRUMS[reelStyle(spool)] });
const DRUMS = { seven: 0.49, mesh: 0.49, spikes: 0.5, rays: 0.5, glass: 0.54, five: 0.4, dots: 0.41, spokes: 0.47, stripes: 0.555, trio: 0.43, cubes: 0.44 }; // the reels whose thread starts further out
const SPOKES = { seven: 4, five: 4, spokes: 6 }; // the reels with a wide gap round the hub, and how many ribs cross it
const USUAL = shapeOf({}), COIL = USUAL.coil;
const coilRadius = (part, { core, full }) => Math.sqrt(core ** 2 + part * (full ** 2 - core ** 2));
const TAU = Math.PI * 2;
const plain = geometry => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
  return g;
};

/* ---------- the reel ---------- */

// A window in the side of the reel: a slice of a ring with round corners.
function windowPath(middle, half, inner, outer, round) {
  const at = (r, a) => [Math.cos(a) * r, Math.sin(a) * r], a0 = middle - half, a1 = middle + half;
  const din = round / inner, dout = round / outer, p = new THREE.Path();
  p.moveTo(...at(outer, a0 + dout));
  p.absarc(0, 0, outer, a0 + dout, a1 - dout, false);
  p.quadraticCurveTo(...at(outer, a1), ...at(outer - round, a1));
  p.lineTo(...at(inner + round, a1));
  p.quadraticCurveTo(...at(inner, a1), ...at(inner, a1 - din));
  p.absarc(0, 0, inner, a1 - din, a0 + din, true);
  p.quadraticCurveTo(...at(inner, a0), ...at(inner + round, a0));
  p.lineTo(...at(outer - round, a0));
  p.quadraticCurveTo(...at(outer, a0), ...at(outer, a0 + dout));
  return p;
}

// A straight slot that goes outwards.
function slotPath(a, from, to, half) {
  const p = new THREE.Path();
  p.absarc(Math.cos(a) * to, Math.sin(a) * to, half, a + Math.PI / 2, a - Math.PI / 2, true);
  p.absarc(Math.cos(a) * from, Math.sin(a) * from, half, a - Math.PI / 2, a - Math.PI * 1.5, true);
  return p;
}

// A ring of teeth round the drum, and long spikes from it to the edge. There are none under the sticker.
function spikes({ radius, core }) {
  const position = [], teeth = 44, high = 0.017, z = WALL / 2 - 0.001;
  const add = (a, from, middle, to, half) => {
    const c = Math.cos(a), s = Math.sin(a), at = (r, side, up) => [c * r - s * side, s * r + c * side, z + up];
    const top = at(middle, 0, high), round = [at(from, 0, 0), at(middle, -half, 0), at(to, 0, 0), at(middle, half, 0)];
    round.forEach((p, i) => position.push(...p, ...round[(i + 1) % 4], ...top));
  };
  const rim = Math.min(core + 0.14, radius - 0.12), end = radius - 0.11;
  for (let k = 0; k < teeth; k++) {
    const a = (k + 0.5) / teeth * TAU - Math.PI / 2, off = Math.abs(((k + 0.5) / teeth + 0.5) % 1 - 0.5) * TAU;
    if (off < 0.5) continue;
    add(a, core + 0.012, core + 0.085, rim, core * 0.068);
    if (k % 2 && end > rim + 0.08) add(a, rim - 0.02, rim + 0.01, end, core * 0.06);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3 * 2), 2));
  g.computeVertexNormals();
  return g;
}

// Thin rings between the hole and the drum.
const rings = ({ hole, core }) => mergeGeometries([0.12, 0.34, 0.56, 0.78, 1].map(part => ring(THREE.MathUtils.lerp(hole + 0.02, core - 0.03, part))));
// A ring at each edge of the pattern.
const edges = ({ radius, hole }) => mergeGeometries([ring(hole + 0.035), ring(radius * 0.9)]);

// Ribs that stand out of a side: rings, and straight bars that go outwards.
const HIGH = 0.02;
function rib(a, from, to, thick) {
  return plain(new THREE.BoxGeometry(to - from, thick, HIGH)).translate((from + to) / 2, 0, WALL / 2 + HIGH / 2 - 0.002).rotateZ(a);
}
function ring(r) {
  const low = WALL / 2 - 0.002;
  return lathe([[r - 0.006, low], [r + 0.006, low], [r + 0.006, low + HIGH], [r - 0.006, low + HIGH], [r - 0.006, low]], 72).rotateX(Math.PI / 2);
}

// Two rings round the drum and thin ribs from them, one in three as far as the edge. There are none under the sticker.
function rays({ radius, core }) {
  const parts = [ring(core + 0.05), ring(core + 0.085)], count = 48, end = radius - 0.075;
  const bar = (a, from, to) => { if (to - from > 0.01) parts.push(rib(a, from, to, 0.016)); };
  for (let k = 0; k < count; k++) {
    const a = k / count * TAU - Math.PI / 2, off = Math.min(k, count - k) / count * TAU, whole = k % 3 === 0;
    bar(a, core + 0.05, core + 0.085);
    if (off > 0.38 && k !== 12) bar(a, core + 0.085, whole ? end : Math.min(end, core + (k % 3 === 1 ? 0.27 : 0.31)));
  }
  return mergeGeometries(parts);
}

// A ring with short bars, like a ladder, and four long ribs.
function ladder({ radius, core }) {
  const parts = [ring(core), ring(Math.min(core + 0.14, radius - 0.1))], end = radius - 0.075;
  for (let k = 0; k < 24; k++) if (Math.min(k, 24 - k) > 2) parts.push(rib(k / 24 * TAU - Math.PI / 2, core, Math.min(core + 0.14, radius - 0.1), 0.014));
  for (let k = 0; k < 4; k++) parts.push(rib(k * Math.PI / 2 + Math.PI / 4, core, end, 0.024));
  return mergeGeometries(parts);
}

// A thin ring near the edge, and pairs of thin lines between the windows.
function panels({ radius, core }) {
  const end = radius - 0.095, parts = [ring(core + 0.05), ring(end)];
  if (end > core + 0.15) for (let k = 0; k < 6; k++) for (const side of [-1, 1]) parts.push(rib(k * Math.PI / 3 - Math.PI / 3 + side * 0.022, core + 0.05, end, 0.008));
  return mergeGeometries(parts);
}

// A line near the edge, with a straight part at each side, where the end of the thread is held.
function flats({ radius }) {
  const r = radius * 0.9, low = WALL / 2 - 0.002, half = 0.31, parts = [];
  const line = [[r - 0.007, low], [r + 0.007, low], [r + 0.007, low + HIGH], [r - 0.007, low + HIGH], [r - 0.007, low]].map(([x, y]) => new THREE.Vector2(x, y));
  for (const middle of [0, Math.PI]) {
    parts.push(plain(new THREE.LatheGeometry(line, 48, middle + Math.PI / 2 + half, Math.PI - half * 2)).rotateX(Math.PI / 2));
    parts.push(plain(new THREE.BoxGeometry(0.014, Math.sin(half) * r * 2, HIGH)).translate(Math.cos(half) * r, 0, low + HIGH / 2).rotateZ(middle));
  }
  return mergeGeometries(parts);
}

function sideGeometry(style, detail, { radius, hole, core }) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius - 0.012, 0, TAU, false);
  const middle = new THREE.Path();
  middle.absarc(0, 0, SPOKES[style] ? core - 0.03 : hole, 0, TAU, true);
  shape.holes.push(middle);
  if (style === 'paper') {
    for (let k = 0; k < 2; k++) {
      const p = new THREE.Path(), a = Math.PI / 2 + k * Math.PI;
      p.absarc(Math.cos(a) * 0.62 * radius, Math.sin(a) * 0.62 * radius, 0.05, 0, TAU, true);
      shape.holes.push(p);
    }
  } else if (style === 'card' || style === 'burst') { // wide slots to see the thread, and holes to hold its end
    const one = style === 'card', half = one ? 0.073 : 0.06, from = core + 0.045 + half, to = Math.min(radius * (one ? 0.752 : 0.869), radius - 0.12) - half;
    if (to > from) for (const degrees of one ? [0] : [30, 150]) shape.holes.push(slotPath(degrees * Math.PI / 180, from, to, half)); // where the third one goes is the sticker
    for (const degrees of one ? [78, 102, 258, 282] : [80, 100, 200, 220, 320, 340]) {
      const p = new THREE.Path(), a = degrees * Math.PI / 180;
      p.absarc(Math.cos(a) * radius * 0.9, Math.sin(a) * radius * 0.9, 0.032, 0, TAU, true);
      shape.holes.push(p);
    }
  } else if (style === 'four') { // four windows, holes to hold the end, and a small one by the hub
    const from = core + 0.1, to = Math.min(radius * 0.83, radius - 0.14), round = Math.min(0.05, (to - from) / 3);
    if (round > 0.03) for (const degrees of [25, 155, 205, 335]) shape.holes.push(windowPath(degrees * Math.PI / 180, 0.2, from, to, round));
    if (core - hole > 0.13) shape.holes.push(windowPath(Math.PI / 2, 0.17, hole + 0.045, core - 0.03, 0.035));
    for (const degrees of [77, 103, 167, 193, 257, 283, 347, 373]) {
      const p = new THREE.Path(), a = degrees * Math.PI / 180;
      p.absarc(Math.cos(a) * radius * 0.905, Math.sin(a) * radius * 0.905, 0.028, 0, TAU, true);
      shape.holes.push(p);
    }
  } else if (style === 'dots') { // small holes in rows, but for where the label and the sticker are
    const step = 0.068, reach = Math.floor(radius / step), corners = detail ? 12 : 6;
    for (let i = -reach; i <= reach; i++) for (let k = -reach; k <= reach; k++) {
      const x = i * step, y = k * step, r = Math.hypot(x, y), rim = Math.min(r - core - 0.06, radius - 0.07 - r);
      if (rim < 0 || (x < 0 && Math.abs(y) < 0.15) || (y < 0 && Math.abs(x) < 0.36)) continue;
      const dot = rim < 0.045 ? 0.0125 : 0.019;
      shape.holes.push(new THREE.Path(Array.from({ length: corners }, (_, n) => new THREE.Vector2(x + Math.cos(-n / corners * TAU) * dot, y + Math.sin(-n / corners * TAU) * dot))));
    }
  } else if (style === 'spokes') { // two slots to see the thread, two rows of small holes between them, and small ones at the edge to hold the end
    const half = 0.042, from = core + 0.09 + half, to = radius * 0.86 - half;
    if (to > from) for (const degrees of [42, 218]) shape.holes.push(slotPath(degrees * Math.PI / 180, from, to, half));
    if (to > from) for (const middle of [101, 186, 6]) for (let k = 0; k < 11; k++) { // there are none under the sticker
      const p = new THREE.Path(), a = (middle + (k - 5) * 4.6) * Math.PI / 180, far = THREE.MathUtils.lerp(core, radius, k % 2 ? 0.22 : 0.39);
      p.absarc(Math.cos(a) * far, Math.sin(a) * far, 0.016, 0, TAU, true);
      shape.holes.push(p);
    }
    for (const degrees of [-8, 8, 172, 188]) shape.holes.push(windowPath(degrees * Math.PI / 180, 0.03, radius * 0.9 - 0.012, radius * 0.9 + 0.012, 0.01));
  } else if (style === 'stripes') { // a window to see how much is left, and holes to hold the end
    const from = core + 0.012, to = Math.max(from + 0.1, radius * 0.95), y = 0.045, half = 0.08, round = 0.035, p = new THREE.Path();
    p.moveTo(-from - round, y + half); p.lineTo(-to + round, y + half); p.quadraticCurveTo(-to, y + half, -to, y + half - round);
    p.lineTo(-to, y - half + round); p.quadraticCurveTo(-to, y - half, -to + round, y - half);
    p.lineTo(-from - round, y - half); p.quadraticCurveTo(-from, y - half, -from, y - half + round);
    p.lineTo(-from, y + half - round); p.quadraticCurveTo(-from, y + half, -from - round, y + half);
    shape.holes.push(p);
    for (const degrees of [29, 51, 118, 141, 211, 231, 309, 329]) {
      const hole = new THREE.Path(), a = degrees * Math.PI / 180;
      hole.absarc(Math.cos(a) * radius * 0.92, Math.sin(a) * radius * 0.92, 0.022, 0, TAU, true);
      shape.holes.push(hole);
    }
  } else if (style === 'trio') { // three windows, rows of small holes between them, and slots at the edge to hold the end
    const step = 0.066, reach = Math.floor(radius / step), corners = detail ? 10 : 5, dot = 0.0165, to = radius * 0.87, turn = Math.PI / 10;
    if (to > core + 0.15) for (const degrees of [92, 212, 332]) {
      shape.holes.push(windowPath(degrees * Math.PI / 180, 0.24, core - 0.015, to, 0.045));
      for (const side of [-1, 1]) shape.holes.push(windowPath(degrees * Math.PI / 180 + side * 0.165, 0.042, radius * 0.94 - 0.018, radius * 0.94 + 0.018, 0.016));
    }
    for (let i = -reach; i <= reach; i++) for (let k = -reach; k <= reach; k++) {
      const x = (i * Math.cos(turn) - k * Math.sin(turn)) * step, y = (i * Math.sin(turn) + k * Math.cos(turn)) * step, far = Math.hypot(x, y);
      const off = Math.abs(((Math.atan2(y, x) * 180 / Math.PI - 92 + 420) % 120) - 60) * Math.PI / 180; // from the middle of the nearest window
      if (far < core + 0.03 || far > radius - 0.09 || (off - 0.24) * far < 0.045 || (y < 0 && Math.abs(x) < 0.36)) continue;
      shape.holes.push(new THREE.Path(Array.from({ length: corners }, (_, n) => new THREE.Vector2(x + Math.cos(-n / corners * TAU) * dot, y + Math.sin(-n / corners * TAU) * dot))));
    }
  } else if (style === 'cubes') { // closed, but for two slots at the edge to hold the end
    for (const degrees of [75, 106]) shape.holes.push(windowPath(degrees * Math.PI / 180, 0.07, radius * 0.935 - 0.022, radius * 0.935 + 0.012, 0.016));
  } else if (style === 'solid') { // a slot to see the thread, and holes to hold its end
    const half = 0.04, from = core + half, to = radius * 0.89 - half;
    if (to > from) shape.holes.push(slotPath(0, from, to, half));
    for (const degrees of [87, 110, 173, 196, 264, 289]) {
      const p = new THREE.Path(), a = degrees * Math.PI / 180;
      p.absarc(Math.cos(a) * radius * 0.89, Math.sin(a) * radius * 0.89, 0.024, 0, TAU, true);
      shape.holes.push(p);
    }
  } else if (style === 'seven') { // seven windows, and small ones at the edge to hold the end
    const from = core + 0.05, to = radius - 0.125, round = Math.min(0.07, (to - from) / 3);
    if (round > 0.03) for (let k = 1; k < 8; k++) shape.holes.push(windowPath(-Math.PI / 2 + k * Math.PI / 4, 0.33, from, to, round));
    for (const degrees of [79, 101, 259, 281]) shape.holes.push(windowPath(degrees * Math.PI / 180, 0.045, radius - 0.105, radius - 0.08, 0.01));
  } else if (style === 'five') { // five windows that are lower, and small ones at the edge to hold the end
    const from = core + 0.1, to = radius - 0.19, round = Math.min(0.06, (to - from) / 3);
    if (round > 0.03) for (let k = 1; k < 6; k++) shape.holes.push(windowPath(-Math.PI / 2 + k * Math.PI / 3, 0.37, from, to, round));
    for (const degrees of [81, 99, 261, 279]) shape.holes.push(windowPath(degrees * Math.PI / 180, 0.03, radius - 0.085, radius - 0.062, 0.01));
  } else if (style === 'spikes') { // closed, but for two openings between the hub and the drum
    for (const [degrees, half] of [[195, 0.68], [-22, 0.56]]) shape.holes.push(windowPath(degrees * Math.PI / 180, half, hole + 0.02, core - 0.03, 0.02));
  } else if (style === 'glass') { // closed, but for six openings between the hub and the drum
    if (core - hole > 0.16) for (let k = 0; k < 6; k++) shape.holes.push(windowPath(k * Math.PI / 3 + Math.PI / 2, 0.42, hole + 0.05, core - 0.04, 0.03));
    for (const degrees of [-9, 9, 171, 189]) shape.holes.push(windowPath(degrees * Math.PI / 180, 0.014, radius - 0.105, radius - 0.08, 0.008));
  } else if (style === 'rays') { // closed, but for a short slot to see the thread
    if (radius > core + 0.3) shape.holes.push(slotPath(0, core + 0.12, core + 0.2, 0.022));
  } else if (style === 'mesh') { // small holes all over, short slots round the drum, and a long one to see how much is left
    const step = 0.072, dot = 0.0235, corners = detail ? 12 : 6, reach = Math.ceil(radius / step);
    const bands = [[hole + 0.035, core - 0.02, -15, 215], [core + 0.12, radius - 0.075, 44, 236]].map(([from, to, a0, a1]) => [from + dot, to - dot, a0, a1]);
    for (let row = -reach * 2; row <= reach * 2; row++) for (let k = -reach; k <= reach; k++) {
      const x = (k + (row & 1) / 2) * step, y = row * step * Math.sqrt(3) / 2, r = Math.hypot(x, y), a = Math.atan2(y, x) * 180 / Math.PI, turn = a < -90 ? a + 360 : a;
      if (!bands.some(([from, to, a0, a1]) => r > from && r < to && turn > a0 && turn < a1)) continue;
      shape.holes.push(new THREE.Path(Array.from({ length: corners }, (_, i) => new THREE.Vector2(x + Math.cos(-i / corners * TAU) * dot, y + Math.sin(-i / corners * TAU) * dot))));
    }
    for (const degrees of [48, 107, 155, 207]) shape.holes.push(windowPath(degrees * Math.PI / 180, 0.19, core + 0.035, core + 0.056, 0.008));
    if (radius * 0.87 > core + 0.12) shape.holes.push(slotPath(-52 * Math.PI / 180, core + 0.07, radius * 0.87, 0.034));
  } else {
    // five windows; the sixth sector stays solid, for the sticker
    const from = core + 0.08, to = radius - 0.155, round = Math.min(0.07, (to - from) / 3);
    if (round > 0.03) for (let k = 1; k < 6; k++) shape.holes.push(windowPath(-Math.PI / 2 + k * Math.PI / 3, 0.4, from, to, round));
  }
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: WALL - 0.02, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: detail ? 3 : 1, curveSegments: detail ? 72 : style === 'seven' ? 20 : 36,
  });
  g.translate(0, 0, -(WALL - 0.02) / 2);
  const relief = { spikes, rays, glass: ladder, five: panels, spokes: flats, trio: rings, cubes: edges }[style];
  return relief ? mergeGeometries([plain(g), relief({ radius, hole, core })]) : plain(g);
}

function lathe(points, segments) {
  return plain(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments));
}

// Half a reel, or the whole of it, with its axis along x. The side at -x is the one people see.
function reelGeometry(style, side, detail, size = USUAL) {
  const { radius, hole, core, width } = size, parts = [], seg = detail ? 96 : 48;
  for (const s of side ? [side] : [-1, 1]) {
    const face = sideGeometry(style, detail, size);
    face.rotateY(s < 0 ? -Math.PI / 2 : Math.PI / 2);
    face.translate(s * (width / 2 - WALL / 2), 0, 0);
    parts.push(face);
    if (!FLAT.includes(style)) { // a raised lip round the edge
      const lip = lathe([[0.07, 0.03], [0.015, 0.034], [0, 0.02], [0, -0.02], [0.015, -0.034], [0.07, -0.03]].map(([r, y]) => [radius - r, y]).reverse(), seg);
      lip.rotateZ(Math.PI / 2);
      lip.translate(s * (width / 2 - WALL / 2), 0, 0);
      parts.push(lip);
    }
  }
  const [from, to] = side ? (side < 0 ? [-width / 2, -0.01] : [0.01, width / 2]) : [-width / 2, width / 2], open = Boolean(SPOKES[style]) || ['spikes', 'glass'].includes(style), tube = open ? 0.016 : Math.min(0.055, (core - hole) / 2);
  const start = open ? core - 0.03 : hole + tube - 0.005, wall = open ? 0 : WALL; // `open`: a gap between the hub and the drum
  const hub = lathe([[hole, from], [hole + tube, from], [hole + tube, to], [hole, to], [hole, from]].reverse(), seg);
  const drum = lathe([[start, from + (side > 0 ? 0 : wall)], [core - 0.012, from + (side > 0 ? 0 : wall)], [core - 0.012, to - (side < 0 ? 0 : wall)], [start, to - (side < 0 ? 0 : wall)]].reverse(), seg);
  for (const g of [hub, drum]) { g.rotateZ(Math.PI / 2); parts.push(g); }
  if (SPOKES[style] && start > hole + tube) {
    for (let k = 0; k < SPOKES[style]; k++) {
      const rib = plain(new THREE.BoxGeometry(to - from - (side ? 0.012 : 0.024), start - hole - tube + 0.012, 0.016));
      rib.translate((from + to) / 2 + side * -0.006, (start + hole + tube) / 2, 0);
      rib.rotateX(k / SPOKES[style] * TAU + Math.PI / SPOKES[style]);
      parts.push(rib);
    }
  } else if (detail && !open && !FLAT.includes(style) && core - hole > 0.08) { // ribs between the hub and the drum
    for (let k = 0; k < 6; k++) {
      const rib = plain(new THREE.BoxGeometry(to - from - WALL, core - hole - 0.045, 0.022));
      rib.translate((from + to) / 2, (core + hole) / 2 + 0.0225, 0);
      rib.rotateX(k * Math.PI / 3 + Math.PI / 6);
      parts.push(rib);
    }
  }
  return mergeGeometries(parts);
}

/* ---------- the thread ---------- */

// Unit coil: radius 1, axis along x. It is scaled to the amount that is left, and `core` is its
// hole: the thread must not be seen through the one of the reel.
// `layers` is how many turns there are from the hole to the edge.
function coilGeometry({ core, radius = 1, width = COIL, layers = TURNS }) {
  const around = new THREE.CylinderGeometry(radius, radius, width, 64, 1, true);
  around.rotateZ(Math.PI / 2);
  // the wall of its hole, which is seen through a clear reel
  const wall = plain(new THREE.CylinderGeometry(core, core, width, 48, 1, true).rotateZ(Math.PI / 2).scale(1, 1, -1)), n = wall.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  const parts = [plain(around), wall];
  for (const s of [-1, 1]) {
    const face = new THREE.RingGeometry(core, radius, 64, 1), p = face.attributes.position, uv = face.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const row = Math.floor(i / 65), k = i % 65; // by index, so the last segment does not wrap backwards
      uv.setXY(i, k / 64, row * layers / TURNS);
    }
    face.rotateY(s * Math.PI / 2);
    face.translate(s * width / 2, 0, 0);
    parts.push(plain(face));
  }
  return mergeGeometries(parts);
}

// The thread itself, turn by turn, for the spool that is looked at from close by.
// Two layers: a full one, and on top of it a last one that stops half way.
const turnsIn = wide => Math.max(6, Math.round(TURNS * wide / COIL));
function threadGeometry(radius, seed, wide) {
  const turns = turnsIn(wide), pitch = wide / turns, thick = pitch / 2 * 0.98, round = 7;
  const position = [], normal = [], uv = [], index = [];
  const tube = (point, count, vOf) => {
    const start = position.length / 3;
    const p = new THREE.Vector3(), q = new THREE.Vector3(), t = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3();
    for (let i = 0; i <= count; i++) {
      point(i / count, p); point(Math.min(1, i / count + 1e-4), q); point(Math.max(0, i / count - 1e-4), t);
      t.subVectors(q, t).normalize();
      out.set(0, p.y, p.z).normalize();
      side.crossVectors(t, out).normalize();
      out.crossVectors(side, t).normalize();
      for (let k = 0; k <= round; k++) {
        const a = k / round * TAU, c = Math.cos(a), s = Math.sin(a);
        const nx = side.x * c + out.x * s, ny = side.y * c + out.y * s, nz = side.z * c + out.z * s;
        position.push(p.x + nx * thick, p.y + ny * thick, p.z + nz * thick);
        normal.push(nx, ny, nz);
        uv.push(k / round, vOf(i / count));
      }
    }
    for (let i = 0; i < count; i++) for (let k = 0; k < round; k++) {
      const a = start + i * (round + 1) + k, b = a + round + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  };
  const layer = (r, laps, direction) => (f, v) => {
    const total = f * laps, whole = Math.floor(total), part = total - whole;
    const across = whole + THREE.MathUtils.smoothstep(part, 0.58, 0.72); // steps over once per lap
    const a = total * TAU;
    return v.set(direction * (-wide / 2 + pitch * (across + 0.5)), Math.cos(a) * r, Math.sin(a) * r);
  };
  const per = 72, last = Math.max(3, Math.round(turns * seed));
  tube(layer(radius - thick - pitch * 0.86, turns - 1, 1), (turns - 1) * per, f => f);
  const top = layer(radius - thick, last, 1), end = new THREE.Vector3();
  tube(top, last * per, f => f * last / turns);
  // the loose end goes out to a hole in the side of the reel
  top(1, end);
  const lead = new THREE.CatmullRomCurve3([end.clone(), ...[0.1, 0.22, 0.36].map((d, i) => {
    const a = d * 1.7, r = radius - thick + [0.004, 0.02, 0.05][i];
    return new THREE.Vector3(THREE.MathUtils.lerp(end.x, wide / 2 + 0.02, (d / 0.36) ** 1.6), Math.cos(a) * r, Math.sin(a) * r);
  })]);
  tube((f, v) => lead.getPoint(f, v), 40, () => last / turns);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

const linear = hex => new THREE.Color(hex).toArray(); // three keeps colours in linear RGB
const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// A colour along a list of them, going round and back to the first.
export function along(list, t) {
  const n = list.length, x = ((t % 1) + 1) % 1 * n, i = Math.floor(x);
  return lerp3(list[i], list[(i + 1) % n], THREE.MathUtils.smoothstep(x - i, 0.1, 0.9));
}

// Three colours side by side in the thread, which twists once per lap: from each side of the
// spool only two of them are seen. `t` goes round the thread, from 0 to 1.
const facing = (list, t) => list[Math.floor((t % 1 + 1) % 1 * list.length)];

/* ---------- materials ---------- */

const shared = new Map();
const once = (key, make) => shared.get(key) ?? shared.set(key, make()).get(key);

const LOOKS = {
  plain: { roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.35 },
  matte: { roughness: 0.92 },
  silk: { roughness: 0.27, metalness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2, sheen: 0.4, sheenRoughness: 0.4 },
  metal: { roughness: 0.36, metalness: 0.62, clearcoat: 0.3, clearcoatRoughness: 0.3 },
  sparkle: { roughness: 1, metalness: 1, clearcoat: 0.6, clearcoatRoughness: 0.12 },
  marble: { roughness: 0.75 },
  wood: { roughness: 0.95 },
  glow: { roughness: 0.6 },
  clear: { roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06, emissiveIntensity: 0.16 },
  carbon: { roughness: 0.82, clearcoat: 0.12, clearcoatRoughness: 0.7 },
  foam: { roughness: 1 },
  soft: { roughness: 0.68, clearcoat: 0.1, clearcoatRoughness: 0.6 },
  gloss: { roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.18 },
};

const grey = () => once('grey', () => windingColours(() => [1, 1, 1]));
function speckled(kind) {
  return once(kind, () => {
    if (kind === 'marble') {
      const veins = noise(26, 300, 51), dots = noise(120, 900, 52);
      return windingColours((u, v) => { const k = veins(u * 26, v * 300) > 0.76 || dots(u * 120, v * 900) > 0.93 ? 0.16 : 1; return [k, k, k]; }, 256);
    }
    if (kind === 'wood') {
      const bands = noise(18, 260, 53);
      return windingColours((u, v) => { const k = 0.62 + 0.5 * bands(u * 18, v * 260); return [k, k * 0.96, k * 0.9]; }, 256);
    }
    const dust = noise(200, 900, 54); // carbon: short bright fibres
    return windingColours((u, v) => { const k = dust(u * 200, v * 900) > 0.86 ? 2.1 : 0.9; return [k, k, k]; }, 256);
  });
}

// How a spool with several colours changes: 'split' has them side by side in the
// thread, 'gradient' along it.
export function blendOf(spool, bambu) {
  if (hexes(spool).length < 2) return null;
  return bambu?.colours.find(c => c.code === spool.code && c.material === spool.material)?.blend
    ?? (/silk/i.test(spool.material) && hexes(spool).length < 4 ? 'split' : 'gradient');
}

// `solid` is for printed pieces and for the thread modelled turn by turn, which
// need no picture of the turns.
export function plasticMaterial(spool, { bambu, solid = false, layers = false } = {}) {
  const look = finish(spool.material, spool.colour), list = hexes(spool).map(linear), blend = blendOf(spool, bambu);
  const material = new THREE.MeshPhysicalMaterial({ ...LOOKS[look] });
  material.userData.look = look;
  let map = null;
  if (!solid) {
    map = ['marble', 'wood', 'carbon'].includes(look) ? speckled(look) : grey();
    if (blend === 'split') map = list.length === 2 ? windingColours((u, v, across) => (across > 0 ? list[0] : list[1]), 8)
      : windingColours((u, v, across) => facing(list, Math.asin(across) / TAU + u));
    if (blend === 'gradient') map = windingColours((u, v, across, turn) => along(list, (turn + u) / TURNS), 64);
    material.normalMap = windingNormals();
    material.normalScale.set(0.9, 0.9);
  } else if (look === 'matte' || look === 'wood' || look === 'foam') {
    material.normalMap = once('grain', () => grainNormals());
    material.normalScale.set(0.25, 0.25);
  }
  material.map = map;
  if (blend && !solid) material.color.setScalar(1);
  else if (blend) material.color.setScalar(1);
  else material.color.setRGB(...list[0]);
  if (map) material.color.multiplyScalar(1 / (map.userData.mean ?? 0.86));
  if (look === 'sparkle') {
    const f = once('flakes', () => flakes());
    material.roughnessMap = material.metalnessMap = f.rough;
    material.clearcoatNormalMap = f.normal;
    for (const t of [f.rough, f.normal]) t.repeat.set(6, 3);
  }
  if (look === 'silk') material.sheenColor.setRGB(...lerp3(list[0], [1, 1, 1], 0.5));
  if (look === 'clear') material.emissive.setRGB(...lerp3(list[0], [1, 1, 1], 0.25));
  if (look === 'glow') { material.emissive.setRGB(...list[0]); material.emissiveIntensity = 0; }
  if (Math.max(...list[0]) < 0.004) material.color.setRGB(0.012, 0.012, 0.013); // pure black hides the shape
  if (layers) layerLines(material, blend ? list : null);
  return material;
}

// Printed plastic: fine lines at every layer, and for a spool with several colours,
// the colour that changes with the height.
function layerLines(material, list) {
  if (list) material.color.setScalar(1);
  material.onBeforeCompile = shader => {
    shader.uniforms.tones = { value: Array.from({ length: 6 }, (_, i) => new THREE.Vector3(...(list ?? [[1, 1, 1]])[i % (list?.length ?? 1)])) };
    shader.uniforms.toneCount = { value: list ? Math.min(6, list.length) : 0 };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float layerY; varying vec3 layerUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nlayerY = position.y; layerUp = normalize(normalMatrix * vec3(0., 1., 0.));');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float layerY; varying vec3 layerUp; uniform vec3 tones[6]; uniform int toneCount;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (toneCount > 0) { float n = float(toneCount), x = mod(layerY / 1.9 * n, n); int i = int(x), j = (i + 1) % toneCount; diffuseColor.rgb *= mix(tones[i], tones[j], smoothstep(.1, .9, fract(x))); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float turnOfLayer = layerY * 6.2832 / .022;
        normal = normalize(normal + layerUp * cos(turnOfLayer) * .3 * (1. - smoothstep(.8, 2.6, fwidth(turnOfLayer))));`);
  };
  material.customProgramCacheKey = () => 'layers';
}

// For the thread that is modelled turn by turn: v goes along it and u round it.
function threadMaterial(spool, bambu, turns) {
  const material = plasticMaterial(spool, { bambu, solid: true }), list = hexes(spool), blend = blendOf(spool, bambu);
  if (!blend) return material;
  material.color.setScalar(1);
  if (blend === 'split' && list.length > 2) {
    material.map = canvasTexture(48, 2048, (ctx, w, h) => {
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x++) { ctx.fillStyle = facing(list, x / w + (1 - y / h) * turns); ctx.fillRect(x, y, 1, 2); }
    });
    return material;
  }
  material.map = canvasTexture(16, 512, (ctx, w, h) => {
    if (blend === 'split') { ctx.fillStyle = list[1]; ctx.fillRect(0, 0, w, h); ctx.fillStyle = list[0]; ctx.fillRect(0, 0, w / 2, h); return; }
    const rgb = list.map(linear), c = new THREE.Color();
    for (let y = 0; y < h; y++) { ctx.fillStyle = `#${c.setRGB(...along(rgb, 1 - y / h)).getHexString()}`; ctx.fillRect(0, y, w, 1); }
  });
  return material;
}

/* ---------- reel styles and sticker ---------- */

const CARDBOARD = ['paper', 'card', 'burst', 'four', 'stripes'], FLAT = [...CARDBOARD, 'dots', 'trio', 'cubes'], PRINTED = FLAT.filter(style => style !== 'trio');
// By the brand. Smartfil has two, so the notes of a spool say "Cardboard reel" if it is that one.
export const reelStyle = ({ brand, notes }) => (/smartfil|smart materials/i.test(brand) && /\bcardboard reel\b/i.test(notes) ? 'stripes' : /bambu/i.test(brand) ? 'dots' : /polymaker|polyterra|prusa/i.test(brand) ? 'paper' : /giantarm/i.test(brand) ? 'solid' : /iboss/i.test(brand) ? 'seven' : /3dfils/i.test(brand) ? 'mesh' : /winkle/i.test(brand) ? 'spikes' : /amazon/i.test(brand) ? 'rays' : /smartfil|smart materials/i.test(brand) ? 'glass' : /unbranded/i.test(brand) ? 'five' : /esun/i.test(brand) ? 'card' : /elegoo/i.test(brand) ? 'burst' : /overture/i.test(brand) ? 'four' : /kingroon/i.test(brand) ? 'spokes' : /geeetech/i.test(brand) ? 'cubes' : /sunlu/i.test(brand) ? 'trio' : 'black');

function reelMaterial(style) {
  return once(`reel ${style}`, () => {
    if (CARDBOARD.includes(style)) return new THREE.MeshStandardMaterial({ map: once('kraft', () => kraft()), roughness: 0.95 });
    if (style === 'glass') return new THREE.MeshPhysicalMaterial({ color: '#E3ECEA', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.13 });
    if (style === 'dots') return new THREE.MeshPhysicalMaterial({ color: '#B4BAB9', roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.5 });
    if (style === 'trio') return new THREE.MeshPhysicalMaterial({ color: '#3A4362', roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.4 });
    if (style === 'spikes') return new THREE.MeshStandardMaterial({ color: '#76736A', roughness: 0.62 }); // recycled, grey
    return new THREE.MeshPhysicalMaterial({ color: '#202326', roughness: 0.46, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  });
}

export function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

// Writes text as large as it fits.
export function fitText(ctx, text, x, y, width, size, weight = 600, family = 'Bricolage Grotesque') {
  do { ctx.font = `${weight} ${size}px "${family}", system-ui, sans-serif`; } while (ctx.measureText(text).width > width && --size > 6);
  ctx.fillText(text, x, y);
  return size;
}

function stickerTexture(spool) {
  return canvasTexture(256, 120, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#FBFAF5';
    roundRect(ctx, 2, 2, w - 4, h - 4, 18); ctx.fill();
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right'; // the next spool hides the left side
    ctx.fillStyle = '#17201D';
    fitText(ctx, spool.id, w - 18, 66, 160, 62, 700);
    ctx.fillStyle = '#4C5753';
    fitText(ctx, spool.material, w - 18, 100, 216, 25, 500);
    hexes(spool).forEach((hex, i, all) => {
      ctx.fillStyle = hex;
      ctx.beginPath(); ctx.moveTo(42, 42); ctx.arc(42, 42, 22, i / all.length * TAU - 1, (i + 1) / all.length * TAU - 1); ctx.fill();
    });
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(42, 42, 22, 0, TAU); ctx.stroke();
  });
}

// Cardboard reels hide the thread, so they carry a printed ring of its colour.
function ringTexture(spool, { hole, radius }) {
  return canvasTexture(512, 512, (ctx, w) => {
    const list = hexes(spool), c = w / 2, g = ctx.createLinearGradient(60, 60, 452, 452);
    list.forEach((hex, i) => g.addColorStop(list.length === 1 ? 0 : i / (list.length - 1), hex));
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c, c, 226, 0, TAU); ctx.arc(c, c, 176, 0, TAU, true); ctx.fill();
    ctx.strokeStyle = 'rgba(60,40,20,.55)'; ctx.lineWidth = 2;
    for (const r of [166, Math.max(104, (hole / radius + 0.03) / 0.93 * 256)]) { ctx.beginPath(); ctx.arc(c, c, r, 0, TAU); ctx.stroke(); }
    ctx.fillStyle = '#3B2A1A'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 34px "Bricolage Grotesque", system-ui, sans-serif';
    const text = `${spool.brand}  ${spool.material}`.toUpperCase().slice(0, 26), wide = [...text].map(ch => ctx.measureText(ch).width + 3);
    let a = -wide.reduce((x, y) => x + y, 0) / 2 / 136;
    [...text].forEach((ch, i) => {
      ctx.save(); ctx.translate(c, c); ctx.rotate(a + wide[i] / 2 / 136); ctx.fillText(ch, 0, -136); ctx.restore();
      a += wide[i] / 136;
    });
  });
}

// Or just the name of the brand, and a label with the material on the left.
function labelTexture(spool) {
  return canvasTexture(1024, 1024, (ctx, w) => {
    const c = w / 2, x = 46, y = c - 100, wide = 236, high = 284;
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = '#2B2622'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 104px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.fillText(spool.brand, c, c - 354);
    ctx.font = '500 34px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.fillText('3D PRINTER FILAMENT', c, c - 262);
    for (const s of [-1, 1]) ctx.fillRect(c + s * 262 - 45, c - 264, 90, 3);
    ctx.fillStyle = '#F8F7F2'; roundRect(ctx, x, y, wide, high, 12); ctx.fill();
    ctx.fillStyle = '#0D4A3B'; ctx.beginPath(); ctx.roundRect(x, y, wide, 92, [12, 12, 0, 0]); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    fitText(ctx, spool.material, x + 22, y + 62, wide - 44, 46, 700);
    ctx.fillStyle = 'rgba(30,45,40,.55)';
    [118, 146, 188, 216, 256].forEach((dy, i) => ctx.fillRect(x + 22, y + dy, [150, 118, 166, 134, 156][i], 7));
  });
}

// Or pale lines that go outwards, and a scale by the slot: the edge of the thread points at the grams that are left.
function scaleTexture(spool, shape) {
  return canvasTexture(1024, 1024, (ctx, w) => {
    const c = w / 2, unit = w / 1.86 / shape.radius, random = rng(7), ink = '#2B2622', font = '"Bricolage Grotesque", system-ui, sans-serif';
    ctx.clearRect(0, 0, w, w);
    ctx.lineCap = 'round';
    for (let i = 0; i < 110; i++) {
      const a = random() * TAU, from = (shape.hole + 0.05 + random() ** 2 * 0.4) * unit, to = Math.min(from + (0.2 + random() * 0.5) * unit, 0.93 * shape.radius * unit);
      ctx.strokeStyle = `rgba(255,236,212,${0.25 + random() * 0.3})`; ctx.lineWidth = 1.5 + random() * 2.5;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * from, c + Math.sin(a) * from); ctx.lineTo(c + Math.cos(a) * to, c + Math.sin(a) * to); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'destination-out'; ctx.lineWidth = 0.135 * unit; ctx.strokeStyle = '#000'; // no lines over the slots
    for (const s of [-1, 1]) {
      const x = s * Math.cos(Math.PI / 6) * unit, y = -Math.sin(Math.PI / 6) * unit;
      ctx.beginPath(); ctx.moveTo(c + x * (shape.core + 0.1), c + y * (shape.core + 0.1)); ctx.lineTo(c + x * 0.82 * shape.radius, c + y * 0.82 * shape.radius); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitText(ctx, spool.brand, c, c - 382, 330, 82, 700);
    ctx.save(); ctx.translate(c, c - 290); ctx.transform(1, 0, -0.2, 1, 0, 0);
    fitText(ctx, spool.material.toUpperCase(), 0, 0, 380, 72, 800);
    ctx.restore();
    // the scale, along the left slot
    ctx.save(); ctx.translate(c, c); ctx.rotate(Math.PI / 6);
    ctx.strokeStyle = ink; ctx.lineWidth = 2.5; ctx.lineCap = 'butt';
    const at = part => -coilRadius(part, shape) * unit, y = 0.1 * unit;
    ctx.beginPath(); ctx.moveTo(at(0.97), y); ctx.lineTo(at(0.04), y); ctx.stroke();
    for (let k = 2; k <= 18; k++) {
      const long = k % 4 === 2;
      ctx.beginPath(); ctx.moveTo(at(k / 20), y); ctx.lineTo(at(k / 20), y + (long ? 24 : 11)); ctx.stroke();
      if (long) { ctx.font = `600 15.5px ${font}`; ctx.fillText(`${Math.round(spool.total_g * k / 20)}g`, at(k / 20), y + 35); }
    }
    ctx.restore();
    // what it is
    ctx.textAlign = 'left';
    roundRect(ctx, 66, c + 22, 210, 38, 7); ctx.fill();
    ctx.fillStyle = '#D9B88C'; fitText(ctx, '3D Printer Filament', 78, c + 42, 188, 23, 700);
    ctx.fillStyle = ink; ctx.font = `600 25px ${font}`;
    ctx.fillText(`Weight: ${spool.total_g / 1000} kg`, 84, c + 86); ctx.fillText('1.75 mm', 96, c + 120);
  });
}

// Or a purple label at the top, with a scale at its edge.
function sectorTexture(spool, shape) {
  return canvasTexture(1024, 1024, (ctx, w) => {
    const unit = w / 1.86 / shape.radius, inner = (shape.core + 0.085) * unit, outer = 0.87 * shape.radius * unit, half = 50 * Math.PI / 180, orange = '#FF9A4D';
    ctx.clearRect(0, 0, w, w);
    ctx.translate(w / 2, w / 2); ctx.rotate(-Math.PI / 2); // x goes up
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, outer, -half, half); ctx.arc(0, 0, inner, half, -half, true); ctx.closePath();
    ctx.fillStyle = '#7C60B4'; ctx.fill(); ctx.clip();
    ctx.lineWidth = 9;
    for (let k = -14; k < 15; k++) { // the tread of a tyre
      ctx.strokeStyle = k % 2 ? 'rgba(255,255,255,.07)' : 'rgba(40,15,90,.12)';
      ctx.beginPath(); ctx.moveTo(inner * 0.6, k * 40); ctx.lineTo((inner + outer) / 2, k * 40 + 34); ctx.lineTo(outer, k * 40); ctx.stroke();
    }
    ctx.restore();
    // the edge of the thread points at the grams that are left
    ctx.save(); ctx.rotate(half);
    ctx.strokeStyle = ctx.fillStyle = orange; ctx.lineWidth = 3; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 17px "Bricolage Grotesque", system-ui, sans-serif';
    for (let k = 4; k <= 16; k++) {
      const x = coilRadius(k / 20, shape) * unit, long = k % 4 === 0;
      if (x < inner + 6 || x > outer - 6) continue;
      ctx.beginPath(); ctx.moveTo(x, -3); ctx.lineTo(x, long ? -26 : -14); ctx.stroke();
      if (long) { ctx.save(); ctx.translate(x, -46); ctx.rotate(Math.PI / 2 - half); ctx.fillText(`${Math.round(spool.total_g * k / 20)}g`, 0, 0); ctx.restore(); }
    }
    ctx.restore();
    ctx.rotate(Math.PI / 2);
    const high = outer - inner, y = f => -(inner + f * high);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitText(ctx, spool.brand.toUpperCase(), 0, y(0.72), 270, 58, 600);
    ctx.fillStyle = orange; ctx.fillRect(-132, y(0.5) - 3, 264, 6);
    ctx.fillStyle = '#fff'; fitText(ctx, spool.material, 0, y(0.26), 230, 54, 800);
  });
}

// Or a white label on the left, with the material and a scale.
function pillTexture(spool, shape) {
  return canvasTexture(1024, 1024, (ctx, w) => {
    const c = w / 2, unit = w / 1.86 / shape.radius, font = '"Bricolage Grotesque", system-ui, sans-serif', ink = '#23282A';
    const left = c - 0.915 * shape.radius * unit, right = c - (shape.core + 0.055) * unit, half = 0.115 * unit;
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = '#F7F8F7'; roundRect(ctx, left, c - half, right - left, half * 2, half); ctx.fill();
    ctx.strokeStyle = 'rgba(40,50,50,.35)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitText(ctx, spool.material, (left + right) / 2, c - half * 0.42, right - left - 56, 38, 700);
    const y = c + half * 0.72;
    for (let g = 200; g <= 800; g += 50) {
      const x = c - coilRadius(g / 1000, shape) * unit, long = g % 200 === 0;
      ctx.fillRect(x - 1, y - (long ? 20 : 11), 2, long ? 20 : 11);
      if (long) { ctx.font = `600 16px ${font}`; ctx.fillText(`${g}g`, x, y - 31); }
    }
  });
}

// Or pale stripes at the bottom, a label, and how much is left over the window.
function stripeTexture(spool, shape) {
  return canvasTexture(1024, 1024, (ctx, w) => {
    const c = w / 2, unit = w / 1.86 / shape.radius, pale = 'rgba(236,222,216,.72)', ink = '#2A2420', font = '"Bricolage Grotesque", system-ui, sans-serif';
    ctx.clearRect(0, 0, w, w);
    ctx.save(); ctx.beginPath(); ctx.arc(c, c, 0.925 * shape.radius * unit, 0, TAU); ctx.clip();
    ctx.fillStyle = pale;
    for (let k = -5; k <= 5; k++) ctx.fillRect(c + (k * 0.213 - 0.054) * unit, c + 0.49 * unit, 0.108 * unit, unit);
    ctx.restore();
    for (const degrees of [211, 231, 309, 329]) { // not over the holes
      const a = degrees * Math.PI / 180; ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(c + Math.cos(a) * 0.92 * shape.radius * unit, c - Math.sin(a) * 0.92 * shape.radius * unit, 0.032 * unit, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = pale; ctx.textBaseline = 'middle';
    for (const part of [0, 0.25, 0.5, 0.75, 1]) {
      const x = c - Math.min(coilRadius(part, shape), 0.913 * shape.radius) * unit, y = c - 0.155 * unit;
      ctx.beginPath(); ctx.moveTo(x - 9, y - 16); ctx.lineTo(x + 9, y - 16); ctx.lineTo(x, y); ctx.fill();
      ctx.save(); ctx.translate(x, y - 26); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'left'; ctx.font = `600 24px ${font}`; ctx.fillText(`${part * 100}%`, 0, 0); ctx.restore();
    }
    const x = c - 0.2 * unit, y = c - 0.78 * unit, wide = 0.6 * unit, high = 0.44 * unit;
    ctx.fillStyle = 'rgba(150,108,62,.22)'; roundRect(ctx, x, y, wide, high, 12); ctx.fill();
    ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    fitText(ctx, spool.material, x + 24, y + 58, wide - 48, 52, 800);
    fitText(ctx, spool.colour.toUpperCase(), x + 24, y + 98, wide - 48, 28, 700);
    ctx.font = `600 24px ${font}`; ctx.fillText(`1.75 mm, ${spool.total_g} g`, x + 24, y + 132);
    const random = rng(21); for (let k = 0, at = x + 26; at < x + wide - 60; k++) { const thick = 2 + Math.floor(random() * 3) * 2; if (k % 2 === 0) ctx.fillRect(at, y + 156, thick, high - 176); at += thick; }
  });
}

// Or cubes in three greys, as if they stood on each other.
function cubeTexture(spool, shape) {
  return canvasTexture(1024, 1024, (ctx, w) => {
    const c = w / 2, unit = w / 1.86 / shape.radius, side = 0.066 * unit, wide = side * Math.sqrt(3) / 2, greys = ['rgba(255,255,255,.1)', 'rgba(255,255,255,.035)', 'rgba(0,0,0,.2)'];
    ctx.clearRect(0, 0, w, w);
    ctx.beginPath(); ctx.arc(c, c, (0.9 * shape.radius - 0.012) * unit, 0, TAU); ctx.arc(c, c, (shape.hole + 0.05) * unit, 0, TAU, true); ctx.clip();
    for (let row = -14; row <= 14; row++) for (let k = -14; k <= 14; k++) {
      const x = c + (k + (row & 1) / 2) * wide * 2, y = c + row * side * 1.5;
      [[[0, 0], [-wide, -side / 2], [0, -side], [wide, -side / 2]], [[0, 0], [wide, -side / 2], [wide, side / 2], [0, side]], [[0, 0], [0, side], [-wide, side / 2], [-wide, -side / 2]]].forEach((face, i) => {
        ctx.fillStyle = greys[i]; ctx.beginPath(); face.forEach(([dx, dy], n) => (n ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy))); ctx.fill();
      });
    }
  });
}

const planeFor = (w, h) => once(`plane ${w} ${h}`, () => new THREE.PlaneGeometry(w, h));

/* ---------- a spool on the shelf ---------- */

export class Spool3D {
  constructor(spool, bambu) {
    Object.assign(this, { spool, bambu, part: share(spool), style: reelStyle(spool), shape: shelfShape(spool) });
    if (this.style === 'dots') this.part *= Math.min(1, spool.total_g / 1000); // a small amount on a reel for 1 kg
    const { shape } = this, { radius, core, width } = shape;
    this.group = new THREE.Group();   // stands on y = 0, turned as the shelf wants
    this.wheel = new THREE.Group();   // turns round its own axis
    this.wheel.position.y = radius;
    this.group.add(this.wheel);
    this.side = new THREE.Group();    // what goes with the near side of the reel
    this.reel = new THREE.Mesh(once(`reel ${this.style} whole ${shape.key}`, () => reelGeometry(this.style, 0, false, shape)), reelMaterial(this.style));
    this.coil = new THREE.Mesh(new THREE.BufferGeometry(), plasticMaterial(spool, { bambu }));
    this.coil.visible = this.part > 0;
    this.wind();
    this.sticker = new THREE.Mesh(planeFor(0.62, 0.29), new THREE.MeshStandardMaterial({ map: stickerTexture(spool), roughness: 0.7, transparent: true }));
    const low = core + 0.08, high = radius - 0.155; // between the drum and the edge
    this.sticker.position.set(-width / 2 - (this.style === 'glass' ? HIGH + 0.002 : 0.004), -(low + high) / 2, 0); // on top of the ribs
    this.sticker.scale.setScalar(THREE.MathUtils.clamp((high - low) / 0.345, 0.2, 1));
    this.sticker.rotation.y = -Math.PI / 2;
    for (const m of [this.reel, this.coil]) { m.castShadow = true; m.receiveShadow = true; }
    this.coil.renderOrder = 1; this.reel.renderOrder = 2; this.sticker.renderOrder = 3;
    this.side.add(this.sticker);
    if (PRINTED.includes(this.style)) {
      this.print = new THREE.Mesh(planeFor(1.86, 1.86), new THREE.MeshStandardMaterial({ map: ({ card: labelTexture, burst: scaleTexture, four: sectorTexture, dots: pillTexture, stripes: stripeTexture, cubes: cubeTexture }[this.style] ?? ringTexture)(spool, shape), roughness: 0.9, transparent: true }));
      this.print.position.x = -width / 2 - 0.003;
      this.print.scale.setScalar(radius);
      this.print.rotation.y = -Math.PI / 2;
      this.print.receiveShadow = true;
      this.print.renderOrder = 2;
      this.side.add(this.print);
    }
    this.wheel.add(this.coil, this.reel, this.side);
    if (spool.status === 'sealed') { this.bag = new Bag(shape); this.wheel.add(this.bag.mesh); }
    // what the pointer touches
    this.proxy = new THREE.Mesh(once(`touch ${shape.key}`, () => new THREE.CylinderGeometry(radius, radius, width, 20).rotateZ(Math.PI / 2).translate(0, radius, 0)));
    this.proxy.visible = false;
    this.group.add(this.proxy);
  }

  // As much thread as there is left.
  wind() {
    const { core, coil } = this.shape, r = coilRadius(this.part, this.shape), hole = Math.min(0.98, Math.ceil(core / r * 50) / 50);
    const layers = THREE.MathUtils.clamp(Math.round((r - core) / 0.0175), 1, TURNS); // the thread is 1.75 mm thick
    this.coil.geometry = once(`coil ${coil.toFixed(3)} ${hole} ${layers}`, () => coilGeometry({ core: hole, width: coil, layers }));
    this.coil.scale.set(1, r, r);
  }

  // Filament that glows in the dark.
  setDusk(level) {
    this.dusk = level * 0.45;
    for (const m of [this.coil, this.thread]) if (m?.material.userData.look === 'glow') m.material.emissiveIntensity = this.dusk;
  }

  // The fine model, for the spool that is looked at from close by.
  setDetail(on) {
    this.reel.visible = !on;
    this.bag?.setDetail(on);
    if (!on) {
      if (this.fine) {
        this.thread.geometry.dispose(); this.thread.material.map?.dispose(); this.thread.material.dispose();
        this.fine.removeFromParent();
        this.fine = this.thread = null;
        this.openUp(0);
        this.wind();
      }
      return;
    }
    this.fine = new THREE.Group();
    this.halves = [-1, 1].map(s => {
      const m = new THREE.Mesh(once(`reel ${this.style} ${s} ${this.shape.key}`, () => reelGeometry(this.style, s, true, this.shape)), reelMaterial(this.style));
      m.castShadow = m.receiveShadow = true;
      m.renderOrder = 2;
      return m;
    });
    const { core: drum, coil: wide } = this.shape, r = coilRadius(this.part, this.shape), full = this.part > 0.02;
    this.thread = new THREE.Mesh(full ? threadGeometry(r, 0.35 + (this.part * 7.3 % 1) * 0.5, wide) : new THREE.BufferGeometry(), threadMaterial(this.spool, this.bambu, turnsIn(wide)));
    this.thread.castShadow = this.thread.receiveShadow = true;
    this.thread.material.emissiveIntensity = this.thread.material.userData.look === 'glow' ? this.dusk ?? 0 : this.thread.material.emissiveIntensity;
    const core = new THREE.Mesh(once(`core ${this.shape.key}`, () => {
      const end = wide / 2 + 0.004, g = lathe([[drum - 0.01, -end], [drum + 0.012, -end], [drum + 0.012, end], [drum - 0.01, end], [drum - 0.01, -end]].reverse(), 72);
      g.rotateZ(Math.PI / 2);
      return g;
    }), reelMaterial('paper'));
    core.castShadow = core.receiveShadow = true;
    core.visible = this.style !== 'glass'; // cardboard, that a clear reel does not have
    this.fine.add(...this.halves, this.thread, core);
    this.wheel.add(this.fine);
    if (full) this.coil.scale.set(0.985, r - 0.026, r - 0.026); // shows between the turns and at the sides
  }

  // Takes the two sides of the reel apart, from 0 to 1.
  openUp(t) {
    this.bag?.slip(Math.min(1, t / 0.6));
    const gap = (this.bag ? THREE.MathUtils.smoothstep(t, 0.5, 1) : t) * 0.98; // the bag goes first
    this.side.position.x = -gap;
    if (this.halves) { this.halves[0].position.x = -gap; this.halves[1].position.x = gap; }
  }

  dispose() {
    this.bag?.dispose();
    this.setDetail(false);
    this.group.removeFromParent();
    this.coil.material.dispose();
    this.sticker.material.map.dispose();
    this.sticker.material.dispose();
    this.print?.material.map.dispose();
    this.print?.material.dispose();
  }
}

/* ---------- a spool of any size ---------- */

// A white spool to see whether it fits somewhere. Its middle is at the origin.
export class Sample {
  constructor() {
    this.group = new THREE.Group(); // turns to the viewer
    this.wheel = new THREE.Group(); // turns round its own axis
    this.reel = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhysicalMaterial({ color: '#D3D6D1', roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.4 }));
    this.coil = new THREE.Mesh(new THREE.BufferGeometry(), plasticMaterial({ material: 'PLA', hex: '#FFFFFF' }));
    this.white = this.coil.material.color.r; // the picture of the turns makes the colour darker
    for (const m of [this.reel, this.coil]) { m.castShadow = m.receiveShadow = true; this.wheel.add(m); }
    this.group.add(this.wheel);
  }

  measure(size) {
    const shape = shapeOf(size);
    this.radius = shape.radius;
    this.reel.geometry.dispose(); this.coil.geometry.dispose();
    this.reel.geometry = reelGeometry('white', 0, false, shape);
    this.coil.geometry = coilGeometry({ core: shape.core, radius: coilRadius(0.8, shape), width: shape.coil });
  }

  paint(hex) { this.coil.material.color.set(hex).multiplyScalar(this.white); }

  dispose() {
    this.group.removeFromParent();
    for (const m of [this.reel, this.coil]) { m.geometry.dispose(); m.material.dispose(); }
  }
}

export { reelGeometry, reelMaterial, stickerTexture };
