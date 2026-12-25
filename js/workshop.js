// The workshop: the wall, the bench, and one big piece of furniture that holds the
// spools and has a bay for the two printers. Everything is placed here.
import * as THREE from 'three';
import { block, Kit, keep, paint, plate, rod, roundedShape, solid } from './parts.js';
import { birch, canvasTexture, grainNormals, plyEdge } from './textures.js';
import { fullName } from './data.js';

export const ROW = 2.46;            // from one board to the next
const BOARD = 0.16, DEPTH = 2.46;   // of the shelf
export const WALL_Z = -1.36;
const NICHE = 12.35;                // width of the bay of the printers, three rows high
const PEEK = 1.75;                  // what is seen under a hanging shelf: the printers show up there
const EDGE = 1.72;                  // what a row needs besides the steps between spools
const FRONT = DEPTH / 2;

const wood = () => keep('wood', () => new THREE.MeshPhysicalMaterial({ map: birch(), roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.6 }));
const edge = () => keep('edge', () => new THREE.MeshStandardMaterial({ map: plyEdge(), roughness: 0.75 }));
const top = () => keep('bench', () => wood().clone());
const topEdge = () => keep('bench edge', () => edge().clone());

// A birch board. The layers show on the front edge.
function board(w, h, d, { upright = false, face = wood(), front = edge() } = {}) {
  const g = block(w, h, d, 0.015, 0.16), uv = g.attributes.uv, n = g.attributes.normal, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (n.getZ(i) > 0.7) {
    if (upright) uv.setXY(i, p.getY(i) * 0.16, p.getX(i) / w + 0.5); else uv.setXY(i, p.getX(i) * 0.16, p.getY(i) / h + 0.5);
  }
  const m = new THREE.Mesh(g, [face, face, face, face, front, face]);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/* ---------- how everything is laid out ---------- */

// Few spools stand apart and turned to the viewer; many stand closer and show the thread.
export function spacing(count) {
  const t = THREE.MathUtils.smoothstep(count, 10, 46);
  return { step: THREE.MathUtils.lerp(1.62, 1.04, t), angle: THREE.MathUtils.lerp(0.86, 0.54, t) };
}

// Chooses rows and columns so that everything is seen as large as possible in a window
// of this shape. In a wide window the printers have their own bay inside the furniture;
// in a tall one the shelf hangs over them.
export function plan(count, aspect) {
  const { step, angle } = spacing(count), need = Math.max(count + 1, 7), choices = [];
  if (aspect > 0.95) {
    const over = Math.round((NICHE - EDGE) / step) + 1, stepOver = (NICHE - EDGE) / (over - 1);
    for (let rows = 3; rows <= 14; rows++) {
      const cols = Math.max(2, Math.ceil((need - Math.max(0, rows - 3) * over) / rows));
      if (cols > 30) continue;
      const side = (cols - 1) * step + EDGE, w = NICHE + BOARD + side, h = rows * ROW + BOARD;
      choices.push({ wide: true, rows, w: w + BOARD * 2, h, angle, y: 0, bays: [
        { x: -(side + BOARD) / 2, width: NICHE, cols: over, step: stepOver, from: 3 },
        { x: (NICHE + BOARD) / 2, width: side, cols, step, from: 0 }] });
    }
  } else {
    for (let cols = 3; cols <= 12; cols++) {
      const rows = Math.max(2, Math.ceil(need / cols)), width = (cols - 1) * step + EDGE;
      choices.push({ wide: false, rows, w: width + BOARD * 2, h: rows * ROW + BOARD, angle, y: 8.2, bays: [{ x: 0, width, cols, step, from: 0 }] });
    }
  }
  const size = c => Math.max((c.w + 0.8) / aspect, c.h + 0.7 + (c.wide ? 0 : PEEK));
  return choices.reduce((a, b) => (size(b) < size(a) - 0.01 ? b : a));
}

/* ---------- the tags on the front of the boards ---------- */

function tagTexture(spool) {
  return canvasTexture(300, 66, (ctx, w, h) => {
    ctx.fillStyle = '#FBFAF5'; ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#17201D';
    ctx.font = '700 40px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.fillText(spool.id, 12, h / 2 + 2);
    const from = ctx.measureText(spool.id).width + 24;
    ctx.fillStyle = '#4C5753';
    ctx.font = '500 29px "Bricolage Grotesque", system-ui, sans-serif';
    let name = spool.colour;
    while (name.length > 2 && ctx.measureText(name).width > w - from - 8) name = `${name.replace(/…$/, '').trim().slice(0, -1).trim()}…`;
    ctx.fillText(name, from, h / 2 + 3);
  });
}

class Tag {
  constructor(width) {
    this.mesh = new THREE.Mesh(keep(`tag ${width.toFixed(3)}`, () => block(width, 0.235, 0.012, 0.004)), [paint('#F4F2EA', 0.8), paint('#F4F2EA', 0.8), paint('#F4F2EA', 0.8), paint('#F4F2EA', 0.8), new THREE.MeshStandardMaterial({ roughness: 0.8, map: null }), paint('#F4F2EA', 0.8)]);
    const uv = this.mesh.geometry.attributes.uv, p = this.mesh.geometry.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / width + 0.5, p.getY(i) / 0.235 + 0.5);
    this.mesh.receiveShadow = this.mesh.castShadow = true;
    this.mesh.visible = false;
    this.key = '';
  }

  show(spool) {
    const key = spool ? `${spool.id} ${fullName(spool)}` : '';
    if (key === this.key) return false;
    this.key = key;
    const face = this.mesh.material[4];
    face.map?.dispose();
    face.map = spool ? tagTexture(spool) : null;
    face.needsUpdate = true;
    this.mesh.visible = Boolean(spool);
    return true;
  }

  dispose() { this.mesh.material[4].map?.dispose(); this.mesh.material[4].dispose(); this.mesh.removeFromParent(); }
}

/* ---------- the workshop ---------- */

const DAY = { wall: new THREE.Color('#8FA79B'), bench: new THREE.Color('#FFFFFF'), front: new THREE.Color('#2F4A43') };
const NIGHT = { wall: new THREE.Color('#17211F'), bench: new THREE.Color('#4A423B'), front: new THREE.Color('#0F1716') };

export class Workshop {
  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    stage.room.scene.add(this.group);
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(220, 140), new THREE.MeshStandardMaterial({ color: DAY.wall, roughness: 0.95, normalMap: grainNormals(512, 128, 0.5, 71) }));
    this.wall.material.normalMap.repeat.set(55, 35);
    this.wall.material.normalScale.setScalar(0.16);
    this.wall.position.z = WALL_Z;
    this.wall.receiveShadow = true;
    this.shelf = new THREE.Group();
    this.bench = new THREE.Group();
    this.group.add(this.wall, this.shelf, this.bench);
    this.tags = [];
    this.night = 0;
    const w = 90, slab = board(w, 0.32, 5.5, { face: top(), front: topEdge() });
    slab.position.set(0, -0.16, WALL_Z + 2.75);
    this.bench.add(slab);
    this.front = solid(block(w, 7, 0.2, 0.02), new THREE.MeshStandardMaterial({ color: DAY.front, roughness: 0.7 }), 0, -3.84, WALL_Z + 5.0, this.bench);
    this.front.castShadow = false;
  }

  // Builds the furniture for a number of spools and a shape of window.
  build(count, aspect) {
    const p = plan(count, aspect), key = JSON.stringify(p);
    if (key === this.key) return false;
    this.key = key;
    this.layout = p;
    for (const m of [...this.shelf.children]) { if (m.userData.own) m.geometry.dispose(); m.removeFromParent(); }
    for (const t of this.tags) t.dispose();
    this.strips = keep('strip', () => new THREE.MeshStandardMaterial({ color: '#F3EEDF', emissive: '#FFE3BC', emissiveIntensity: 0, roughness: 0.5 }));
    this.glows = keep('glow', () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, map: canvasTexture(64, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgb(255,214,160)'); g.addColorStop(0.2, 'rgb(176,136,92)'); g.addColorStop(0.6, 'rgb(78,58,40)'); g.addColorStop(1, 'rgb(26,20,15)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }) }));
    const put = (m, x, y, z = 0) => { m.position.set(x, p.y + y, z); m.userData.own = true; this.shelf.add(m); return m; };
    const uprights = new Set();
    for (const bay of p.bays) {
      for (const s of [-1, 1]) uprights.add((bay.x + s * (bay.width / 2 + BOARD / 2)).toFixed(3));
      for (let r = bay.from; r <= p.rows; r++) {
        if (r === p.rows) continue; // the top board covers everything
        if (r > 0 || !p.wide) put(board(bay.width, BOARD, DEPTH), bay.x, r * ROW + BOARD / 2);
        else put(board(bay.width, BOARD, DEPTH), bay.x, BOARD / 2);
      }
      // strips of light under the boards, and their light on the wall
      for (let r = bay.from; r < p.rows; r++) {
        const high = (r + 1) * ROW;
        const strip = put(new THREE.Mesh(new THREE.BoxGeometry(bay.width - 0.2, 0.03, 0.09), this.strips), bay.x, high - 0.016, FRONT - 0.2);
        strip.castShadow = false;
        const glow = put(new THREE.Mesh(new THREE.PlaneGeometry(bay.width, ROW - BOARD), this.glows), bay.x, high - (ROW - BOARD) / 2, WALL_Z + 0.012);
        glow.renderOrder = -1;
      }
      if (bay.from > 0) { // the bay of the printers has a strip as well
        const strip = put(new THREE.Mesh(new THREE.BoxGeometry(bay.width - 0.2, 0.03, 0.09), this.strips), bay.x, bay.from * ROW - 0.016, FRONT - 0.2);
        strip.castShadow = false;
        put(new THREE.Mesh(new THREE.PlaneGeometry(bay.width, bay.from * ROW), this.glows), bay.x, bay.from * ROW / 2, WALL_Z + 0.012).renderOrder = -1;
      }
    }
    put(board(p.w, BOARD, DEPTH), this.centreX(p), p.rows * ROW + BOARD / 2);
    for (const x of uprights) put(board(BOARD, p.rows * ROW, DEPTH, { upright: true }), Number(x), p.rows * ROW / 2);
    if (!p.wide) this.brackets(p, put);
    this.centre = this.centreX(p);
    this.tags = [];
    this.box = new THREE.Box3(new THREE.Vector3(this.centre - p.w / 2 - 0.1, p.y - (p.wide ? 0.5 : PEEK), -1.2), new THREE.Vector3(this.centre + p.w / 2 + 0.1, p.y + p.h + 0.1, p.wide ? 2.2 : 1.3));
    // where the printers stand, on the bench
    const bay = p.bays[0], left = p.wide ? bay.x - bay.width / 2 : -NICHE / 2;
    this.places = { x1c: new THREE.Vector3(left + 0.32 + 1.945, 0, WALL_Z + 0.2 + 1.945), a1: new THREE.Vector3(left + 0.32 + 3.89 + 0.5 + 2.27, 0, WALL_Z + 0.25 + 2.05) };
    const box = this.box.clone().expandByPoint(new THREE.Vector3(left, -0.3, 0)).expandByPoint(new THREE.Vector3(left + NICHE, 6.9, 0));
    const middle = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    this.stage.room.aim(middle.setZ(0.4), Math.hypot(size.x, size.y) / 2 + 1);
    this.stage.bounds.set(new THREE.Vector3(box.min.x, 0.6, -1), new THREE.Vector3(box.max.x, box.max.y, 2));
    this.setNight(this.night);
    return true;
  }

  centreX(p) {
    const xs = p.bays.flatMap(b => [b.x - b.width / 2, b.x + b.width / 2]);
    return (Math.min(...xs) + Math.max(...xs)) / 2;
  }

  brackets(p, put) { // what holds a hanging shelf
    const k = new Kit(), iron = paint('#23292B', 0.5);
    for (const s of [-1, 1]) {
      k.add(block(0.09, 0.9, 0.05, 0.01), iron, s * p.w * 0.3, -0.47, WALL_Z + 0.04);
      k.add(block(0.09, 0.05, 2.0, 0.01), iron, s * p.w * 0.3, -0.03, WALL_Z + 1.02);
      k.add(block(0.05, 0.05, 1.05, 0.01), iron, s * p.w * 0.3, -0.42, WALL_Z + 0.42, [-0.82, 0, 0]);
    }
    for (const m of k.build().children.slice()) put(m, 0, 0);
  }

  // All the places for spools, from the top row to the lowest one.
  slots() {
    if (this.listed === this.layout) return this.list;
    const p = this.layout, list = [];
    for (let r = p.rows - 1; r >= 0; r--) for (const bay of p.bays) {
      if (r < bay.from) continue;
      for (let c = 0; c < bay.cols; c++) {
        const x = bay.x + (c - (bay.cols - 1) / 2) * bay.step;
        list.push({ position: new THREE.Vector3(x, p.y + r * ROW + BOARD, 0.02), angle: p.angle, step: bay.step });
      }
    }
    this.listed = p;
    return (this.list = list);
  }

  // Puts the right name under each place.
  setTags(spools) {
    const slots = this.slots();
    let changed = false;
    slots.forEach((slot, i) => {
      const spool = spools[i];
      if (!this.tags[i]) {
        if (!spool) return;
        const tag = this.tags[i] = new Tag(Math.min(1.3, slot.step * 0.9));
        tag.mesh.position.copy(slot.position).add(new THREE.Vector3(0, -BOARD / 2 - 0.01, FRONT + 0.005));
        tag.mesh.rotation.x = -0.05;
        this.shelf.add(tag.mesh);
      }
      if (this.tags[i].show(spool)) changed = true;
    });
    return changed;
  }

  setNight(t) {
    this.night = t;
    this.wall.material.color.lerpColors(DAY.wall, NIGHT.wall, t);
    this.front.material.color.lerpColors(DAY.front, NIGHT.front, t);
    for (const m of [top(), topEdge()]) m.color.lerpColors(DAY.bench, NIGHT.bench, t);
    if (this.strips) { this.strips.emissiveIntensity = t * 2.6; this.glows.opacity = t * 0.55; }
    const { room } = this.stage, mix = (a, b) => a + (b - a) * t;
    room.key.intensity = mix(2.3, 0.22); room.sky.intensity = mix(1.9, 0.75); room.lamp.intensity = mix(0, 1.9);
    room.key.color.set('#FFF3E0').lerp(new THREE.Color('#AFC4F0'), t);
    room.sky.color.set('#EAF1FF').lerp(new THREE.Color('#FFEBD2'), t);
    room.scene.environmentIntensity = mix(0.24, 0.1);
  }
}
