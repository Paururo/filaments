// The pieces that the printer makes to try colours on. All of them are drawn by code.
// A piece stands on y = 0 and is made of parts; each part takes one of the colours.
import * as THREE from 'three';
import { join, plate, rod, turned, tube } from './parts.js';

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const at = (g, x, y, z) => g.clone().translate(x, y, z);
const pointing = (g, from, direction) => g.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction.clone().normalize())).translate(from.x, from.y, from.z);

// A closed surface given by its radius at each height and angle.
function surface(radius, y0, y1, { around = 120, up = 80, wall = 0 } = {}) {
  const position = [], index = [], rows = wall ? up * 2 + 1 : up;
  for (let j = 0; j <= rows; j++) {
    const inner = j > up, t = inner ? 1 - (j - up - 1) / up : j / up, y = y0 + (y1 - y0) * t;
    for (let i = 0; i <= around; i++) {
      const a = i / around * TAU, r = Math.max(0.0005, radius(t, a) - (inner ? wall : 0));
      position.push(Math.cos(a) * r, inner && t === 0 ? y + wall : y, Math.sin(a) * r);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i, b = a + around + 1;
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3 * 2), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // the seam: the first and the last column are the same points
  const n = g.attributes.normal;
  for (let j = 0; j <= rows; j++) {
    const a = j * (around + 1), b = a + around;
    const v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

const base = (r, h = 0.09) => turned([[0, 0], [r - 0.02, 0], [r, 0.02], [r, h - 0.03], [r - 0.03, h], [0, h]], 72);

/* ---------- phage ---------- */

function phage() {
  // the head: a long icosahedron covered with small knobs, as the real capsid
  const phi = (1 + Math.sqrt(5)) / 2, ico = new THREE.IcosahedronGeometry(1, 0), p = ico.attributes.position;
  const tilt = new THREE.Quaternion().setFromUnitVectors(V(0, 1, phi).normalize(), UP);
  const place = v => { const q = v.clone().applyQuaternion(tilt); q.y += Math.sign(q.y) * (Math.abs(q.y) > 0.2 ? 0.16 : 0); return q.multiplyScalar(0.41).add(V(0, 1.42, 0)); };
  const faces = [], knobs = new Map(), n = 5, knob = new THREE.SphereGeometry(0.047, 10, 8);
  for (let f = 0; f < p.count; f += 3) {
    const [a, b, c] = [0, 1, 2].map(k => place(V(p.getX(f + k), p.getY(f + k), p.getZ(f + k))));
    faces.push(a, b, c);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const q = a.clone().multiplyScalar(i / n).addScaledVector(b, j / n).addScaledVector(c, (n - i - j) / n);
      knobs.set(q.toArray().map(v => v.toFixed(3)).join(), q);
    }
  }
  const body = new THREE.BufferGeometry().setFromPoints(faces);
  body.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(faces.length * 2), 2));
  body.computeVertexNormals();
  const head = join([body, ...[...knobs.values()].map(q => at(knob, q.x, q.y, q.z))]);
  // the tail: rings one on top of the other
  const line = [[0, 0.36], [0.1, 0.36]];
  for (let k = 0; k < 15; k++) { const y = 0.37 + k * 0.036; line.push([0.105, y], [0.132, y + 0.007], [0.137, y + 0.017], [0.132, y + 0.027], [0.105, y + 0.034]); }
  line.push([0.07, 0.92], [0, 0.92]);
  const collar = turned([[0, 0.9], [0.07, 0.9], [0.16, 0.925], [0.17, 0.945], [0.16, 0.965], [0.08, 0.98], [0.08, 1.02], [0, 1.02]], 48);
  const tail = join([turned(line, 48), collar]);
  // six legs, with knees and feet, and the plate they hold on to
  const hexagon = new THREE.Shape(Array.from({ length: 6 }, (_, i) => new THREE.Vector2(Math.cos(i / 6 * TAU) * 0.27, Math.sin(i / 6 * TAU) * 0.27)));
  const legs = [plate(hexagon, 0.1, 0.02).rotateX(Math.PI / 2).translate(0, 0.33, 0)];
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) / 6 * TAU, out = V(Math.cos(a), 0, Math.sin(a)), q = (r, y) => out.clone().multiplyScalar(r).setY(y).toArray();
    legs.push(tube([q(0.2, 0.33), q(0.36, 0.52), q(0.53, 0.74), q(0.6, 0.79)], 0.032, 22, 12));
    legs.push(tube([q(0.6, 0.79), q(0.67, 0.6), q(0.76, 0.3), q(0.83, 0.1)], 0.028, 22, 12));
    legs.push(at(new THREE.SphereGeometry(0.052, 18, 14), ...q(0.6, 0.79)), at(new THREE.SphereGeometry(0.052, 18, 14), ...q(0.83, 0.11)));
    legs.push(pointing(rod(0.02, 0.18, 'y', 12, 0.001).translate(0, 0.09, 0), out.clone().multiplyScalar(0.16).setY(0.29), out.clone().multiplyScalar(0.35).setY(-1)));
  }
  legs.push(at(rod(0.05, 0.3), 0, 0.2, 0));
  return [{ name: 'Head', geometry: head }, { name: 'Tail', geometry: tail }, { name: 'Legs', geometry: join(legs) }, { name: 'Base', geometry: base(0.95, 0.09) }];
}

/* ---------- virus ---------- */

function virus() {
  const c = V(0, 1.04, 0), r = 0.56, spikes = [], bumps = [], n = 66;
  const stem = rod(0.024, 0.24, 'y', 12, 0.038).translate(0, 0.12, 0);
  const lobe = new THREE.SphereGeometry(0.066, 16, 12).scale(1, 0.82, 1);
  const crown = join([0, 1, 2].map(i => at(lobe, Math.cos(i / 3 * TAU) * 0.052, 0.25, Math.sin(i / 3 * TAU) * 0.052)));
  const drop = new THREE.SphereGeometry(0.036, 12, 8).scale(1, 0.55, 1);
  for (let i = 0; i < n; i++) {
    const y = 1 - (i + 0.5) / n * 2, a = i * 2.399963, q = Math.sqrt(1 - y * y), d = V(Math.cos(a) * q, y, Math.sin(a) * q);
    if (y > -0.86) spikes.push(pointing(stem, c.clone().addScaledVector(d, r - 0.02), d), pointing(crown, c.clone().addScaledVector(d, r - 0.02), d));
    for (let k = 0; k < 2; k++) {
      const y2 = 1 - (i + 0.25 + k * 0.5) / n * 2, a2 = (i + 0.5 + k * 0.31) * 2.399963, q2 = Math.sqrt(1 - y2 * y2), e = V(Math.cos(a2) * q2, y2, Math.sin(a2) * q2);
      if (e.angleTo(d) > 0.1) bumps.push(pointing(drop, c.clone().addScaledVector(e, r), e));
    }
  }
  const foot = turned([[0, 0], [0.5, 0], [0.52, 0.02], [0.52, 0.05], [0.46, 0.085], [0.2, 0.13], [0.09, 0.22], [0.08, 0.34], [0.15, 0.47], [0.3, 0.565], [0.29, 0.6], [0, 0.5]], 72);
  return [{ name: 'Body', geometry: at(new THREE.SphereGeometry(r, 72, 48), c.x, c.y, c.z) }, { name: 'Spikes', geometry: join(spikes) }, { name: 'Dots', geometry: join(bumps) }, { name: 'Stand', geometry: foot }];
}

/* ---------- DNA ---------- */

function helix() {
  const r = 0.4, y0 = 0.16, y1 = 1.86, turns = 1.55, strand = shift => (t => { const a = t * turns * TAU + shift; return [Math.cos(a) * r, y0 + (y1 - y0) * t, Math.sin(a) * r]; });
  const gap = 2.45, one = strand(0), two = strand(gap), ribbon = f => {
    // a flat band that follows the strand, as strong prints have it
    const steps = 150, position = [], index = [], around = 14;
    for (let i = 0; i <= steps; i++) {
      const p = V(...f(i / steps)), q = V(...f(i / steps + 0.001)), t = q.sub(p).normalize(), out = V(p.x, 0, p.z).normalize(), side = V(0, 0, 0).crossVectors(t, out).normalize();
      const grow = Math.min(1, Math.min(i, steps - i) / 3 + 0.25);
      for (let k = 0; k <= around; k++) { const a = k / around * TAU, s = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.6 * 0.1 * grow, o = Math.sin(a) * 0.045 * grow; position.push(p.x + side.x * s + out.x * o, p.y + side.y * s + out.y * o, p.z + side.z * s + out.z * o); }
    }
    for (let i = 0; i < steps; i++) for (let k = 0; k < around; k++) { const a = i * (around + 1) + k, b = a + around + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3 * 2), 2));
    g.setIndex(index); g.computeVertexNormals();
    return g;
  };
  const left = [], right = [], count = 17;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.6) / count, a = V(...one(t)), b = V(...two(t)), m = a.clone().lerp(b, 0.5), long = a.distanceTo(m);
    const bar = new THREE.CapsuleGeometry(0.042, long - 0.05, 6, 14).translate(0, long / 2 - 0.004, 0);
    left.push(pointing(bar, m, a.clone().sub(m)));
    right.push(pointing(bar, m, b.clone().sub(m)));
  }
  const foot = turned([[0, 0], [0.62, 0], [0.64, 0.02], [0.64, 0.07], [0.58, 0.12], [0.1, 0.16], [0, 0.16]], 72);
  const posts = [one(0), two(0)].map(([x, y, z]) => at(rod(0.05, 0.16, 'y', 16), x, 0.11, z));
  return [{ name: 'First strand', geometry: ribbon(one) }, { name: 'Second strand', geometry: ribbon(two) }, { name: 'Bases', geometry: join([...left]) }, { name: 'Other bases', geometry: join([...right, foot, ...posts]) }];
}

/* ---------- cactus ---------- */

function cactus() {
  const ribs = 11, skin = (r, waist = 0) => (t, a) => {
    const end = Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.72) / 0.28) ** 2.2));
    return r * end * (1 + 0.13 * Math.pow(Math.abs(Math.cos(a * ribs / 2)), 1.3) - 0.07) * (1 - waist * (1 - t) ** 3);
  };
  const body = surface(skin(0.34, 0.12), 0.5, 1.66, { around: 176, up: 90 });
  // the arms: the same ribbed skin, bent along a curve
  const arm = (points, r, k) => {
    const curve = new THREE.CatmullRomCurve3(points.map(p => V(...p))), steps = 70, around = 88, position = [], index = [];
    const side = V(0, 0, 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, p = curve.getPointAt(t), d = curve.getTangentAt(t), out = V(0, 0, 0).crossVectors(d, side).normalize();
      const end = Math.sqrt(Math.max(0.0001, 1 - Math.max(0, (t - 0.74) / 0.26) ** 2.2));
      for (let j = 0; j <= around; j++) {
        const a = j / around * TAU, q = r * end * (1 + 0.15 * Math.abs(Math.cos(a * k / 2)) ** 1.3 - 0.07);
        position.push(p.x + (out.x * Math.cos(a) + side.x * Math.sin(a)) * q, p.y + (out.y * Math.cos(a) + side.y * Math.sin(a)) * q, p.z + (out.z * Math.cos(a) + side.z * Math.sin(a)) * q);
      }
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < around; j++) { const a = i * (around + 1) + j, b = a + around + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3 * 2), 2));
    g.setIndex(index); g.computeVertexNormals();
    return g;
  };
  const plant = join([body, arm([[0.2, 0.86, 0], [0.46, 0.87, 0], [0.6, 1.0, 0], [0.61, 1.2, 0], [0.6, 1.42, 0]], 0.135, 8), arm([[-0.2, 1.02, 0], [-0.43, 1.03, 0], [-0.56, 1.13, 0], [-0.57, 1.3, 0]], 0.115, 8)]);
  // spines on the ribs
  const thorn = rod(0.013, 0.07, 'y', 6, 0.001).translate(0, 0.03, 0), spines = [];
  for (let i = 0; i < ribs; i++) for (let k = 0; k < 8; k++) {
    const a = i / ribs * TAU, t = 0.1 + k * 0.105 + (i % 2) * 0.05, r = skin(0.34, 0.12)(t, a), y = 0.5 + 1.16 * t;
    if (t > 0.94) continue;
    for (const s of [-1, 0, 1]) spines.push(pointing(thorn, V(Math.cos(a) * r, y, Math.sin(a) * r), V(Math.cos(a + s * 0.55), 0.25 + Math.max(0, t - 0.6) * 1.5 + (s ? 0 : 0.3), Math.sin(a + s * 0.55))));
  }
  // flowers: two rings of petals round a middle
  const flower = (size, x, y, z, lean = [0, 0, 0]) => {
    const petal = new THREE.SphereGeometry(1, 14, 10).scale(0.052, 0.018, 0.1).translate(0, 0, 0.1), list = [];
    for (const [n, tilt, s, turn] of [[8, -0.35, 1, 0], [6, -0.95, 0.8, 0.4]]) for (let i = 0; i < n; i++) list.push(petal.clone().scale(s, s, s).rotateX(tilt).rotateY((i + turn) / n * TAU));
    list.push(new THREE.SphereGeometry(0.036, 14, 10).translate(0, 0.035, 0));
    return join(list).scale(size, size, size).rotateX(lean[0]).rotateZ(lean[2]).translate(x, y, z);
  };
  const flowers = join([flower(1.25, 0, 1.655, 0), flower(0.85, 0.6, 1.415, 0), flower(0.75, -0.57, 1.3, 0)]);
  const pot = turned([[0, 0], [0.36, 0], [0.38, 0.02], [0.47, 0.42], [0.55, 0.42], [0.56, 0.44], [0.57, 0.6], [0.55, 0.62], [0.5, 0.62], [0.48, 0.55], [0, 0.54]], 72);
  return [{ name: 'Plant', geometry: plant }, { name: 'Pot', geometry: pot }, { name: 'Flowers', geometry: flowers }, { name: 'Spines', geometry: join(spines) }];
}

/* ---------- vase ---------- */

// The vase changes colour as it grows, so it has as many bands as colours.
function vase(count) {
  const line = new THREE.SplineCurve([[0.4, 0], [0.58, 0.25], [0.66, 0.55], [0.56, 0.95], [0.36, 1.32], [0.33, 1.52], [0.47, 1.84]].map(p => new THREE.Vector2(...p)));
  const table = line.getPoints(300), radiusAt = y => { let i = 0; while (i < 299 && table[i + 1].y < y) i++; const [a, b] = [table[i], table[i + 1]]; return a.x + (b.x - a.x) * Math.min(1, Math.max(0, (y - a.y) / (b.y - a.y || 1))); };
  const height = 1.84, folds = 9, twist = 1.35;
  const r = (y, a) => radiusAt(y) * (1 + 0.11 * Math.pow(Math.abs(Math.sin((a + y / height * twist) * folds / 2)), 0.75) - 0.05);
  return Array.from({ length: count }, (_, k) => {
    const y0 = height * k / count, y1 = height * (k + 1) / count;
    return { name: ['Bottom', 'Second band', 'Third band', 'Top'][count === 2 && k ? 3 : count === 3 && k === 2 ? 3 : k], geometry: surface((t, a) => r(y0 + (y1 - y0) * t, a), y0, y1, { around: 270, up: Math.round(64 / count), wall: 0.035 }) };
  });
}

/* ---------- all of them ---------- */

export const PIECES = {
  phage: { name: 'Phage', make: phage, sizes: [3, 4] },
  virus: { name: 'Virus', make: virus, sizes: [3, 4] },
  helix: { name: 'DNA', make: helix, sizes: [4] },
  cactus: { name: 'Cactus', make: cactus, sizes: [3, 4] },
  vase: { name: 'Vase', make: vase, sizes: [2, 3, 4] },
};

const made = new Map();
// The parts of a piece for a number of colours. With fewer colours than parts, the
// last parts share the colours of the first ones.
export function pieceParts(kind, count) {
  const key = `${kind} ${kind === 'vase' ? count : ''}`;
  if (!made.has(key)) made.set(key, PIECES[kind].make(count));
  return made.get(key).map((part, i) => ({ ...part, slot: i % count }));
}

export const partNames = (kind, count) => pieceParts(kind, count).slice(0, count).map(p => p.name);

// Where the nozzle goes at each height: points of the piece, in order round it.
export function toolPath(kind, count, layers = 48) {
  const key = `path ${kind}`;
  if (made.has(key)) return made.get(key);
  const height = 1.9, rows = Array.from({ length: layers }, () => []);
  for (const { geometry } of pieceParts(kind, count)) {
    const p = geometry.attributes.position, skip = Math.max(1, Math.floor(p.count / 6000));
    for (let i = 0; i < p.count; i += skip) { const row = Math.floor(p.getY(i) / height * layers); if (rows[row]) rows[row].push([p.getX(i), p.getZ(i)]); }
  }
  let last = [[0, 0]];
  const path = rows.map(row => {
    if (!row.length) return last;
    const few = row.filter((_, i) => i % Math.max(1, Math.floor(row.length / 14)) === 0);
    last = few.sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
    return last;
  });
  made.set(key, path);
  return path;
}
