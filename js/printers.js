// The two printers of the workshop: an X1C with its AMS on top, and an A1 with an AMS
// lite beside it. Sizes come from the public drawings; there are no logos on them.
//
// Both have the same methods. nozzleTo(x, z, h) puts the nozzle over a point of the bed,
// at a height over it: the X1C lowers its bed, the A1 slides its bed and lifts the beam.
import * as THREE from 'three';
import { block, Kit, metal, paint, plate, rod, roundedHole, roundedShape, solid, tube, turned } from './parts.js';
import { canvasTexture, grainNormals } from './textures.js';
import { fitText, roundRect } from './spool3d.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const flat = [-Math.PI / 2, 0, 0]; // lays a plate down

const silver = () => paint('#C6CBCE', 0.4, { metalness: 0.32, clearcoat: 0.2, clearcoatRoughness: 0.5 });
const alloy = () => paint('#BAC0C3', 0.36, { metalness: 0.62 });
const white = () => paint('#C9CDCD', 0.52, { clearcoat: 0.22, clearcoatRoughness: 0.45 });
const slate = () => paint('#5C6367', 0.55, { clearcoat: 0.12, clearcoatRoughness: 0.6 });
const dark = () => paint('#1B1E20', 0.5);
const black = () => paint('#0E1011', 0.3, { clearcoat: 0.8, clearcoatRoughness: 0.12 });
const steel = () => metal('#CDD2D4', 0.26);
const brass = () => metal('#C99A45', 0.3);
const chamber = () => paint('#4D5357', 0.78);
const smoke = (opacity = 0.42) => paint('#23282B', 0.34, { transparent: true, opacity, clearcoat: 0.25, clearcoatRoughness: 0.3, depthWrite: false, side: THREE.DoubleSide });
const lit = (color, level = 1) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: level, roughness: 0.4 });

function label(text, w, h, { ink = '#2A3033', weight = 650, align = 'center', px = 220 } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({
    transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    map: canvasTexture(Math.round(w * px), Math.round(h * px), (ctx, a, b) => {
      ctx.clearRect(0, 0, a, b); ctx.fillStyle = ink; ctx.textBaseline = 'middle'; ctx.textAlign = align;
      fitText(ctx, text, align === 'center' ? a / 2 : 2, b * 0.54, a - 4, Math.round(b * 0.95), weight);
    }),
  }));
  m.receiveShadow = true;
  return m;
}

/* ---------- the small screens ---------- */

class Screen {
  constructor(w, h, px = 460) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = px; this.canvas.height = Math.round(px * h / w);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: '#050606', roughness: 0.12, emissive: '#FFFFFF', emissiveMap: this.texture, emissiveIntensity: 0.9 }));
  }

  // A line of text, the colours in use and how much of the print is done.
  draw({ title = 'Ready', note = '', colours = [], progress = null }) {
    const ctx = this.canvas.getContext('2d'), { width: w, height: h } = this.canvas, m = w * 0.06;
    ctx.fillStyle = '#101413'; ctx.fillRect(0, 0, w, h);
    const ring = h * 0.3, cx = w - m - ring, cy = h * 0.46;
    ctx.lineWidth = h * 0.075; ctx.lineCap = 'round';
    ctx.strokeStyle = '#2A322F'; ctx.beginPath(); ctx.arc(cx, cy, ring, 0, 7); ctx.stroke();
    if (progress > 0) { ctx.strokeStyle = '#41C46C'; ctx.beginPath(); ctx.arc(cx, cy, ring, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress); ctx.stroke(); }
    ctx.fillStyle = '#F2F5F2'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    fitText(ctx, progress === null ? 'OK' : `${Math.round(progress * 100)}%`, cx, cy + 2, ring * 1.5, h * 0.17, 650);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const room = w - m * 2 - ring * 2 - h * 0.12;
    fitText(ctx, title, m, h * 0.34, room, h * 0.21, 700);
    ctx.fillStyle = '#94A49C';
    if (note) fitText(ctx, note, m, h * 0.52, room, h * 0.12, 500);
    colours.forEach((hex, i) => { ctx.fillStyle = hex; roundRect(ctx, m + i * h * 0.2, h * 0.68, h * 0.16, h * 0.16, h * 0.045); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2; ctx.stroke(); });
    this.texture.needsUpdate = true;
  }
}

/* ---------- parts that both have ---------- */

function buildPlate(kit, color, y = 0) {
  const sheet = paint(color, 0.52, { metalness: color === '#B58F52' ? 0.55 : 0.2 });
  sheet.normalMap ??= grainNormals(256, 110, 0.7, 91);
  sheet.normalScale.setScalar(0.45);
  sheet.normalMap.repeat.set(5, 5);
  kit.add(plate(roundedShape(2.6, 2.6, 0.07), 0.024, 0.006), sheet, 0, y - 0.012, 0, flat);
  for (const x of [-0.95, 0.95]) kit.add(plate(roundedShape(0.42, 0.16, 0.05), 0.024, 0.006), sheet, x, y - 0.012, 1.33, flat);
}

class Printer {
  constructor() {
    this.group = new THREE.Group();
    this.stand = new THREE.Group(); // the piece goes here, on the bed
    this.glow = 0.5;
  }

  say(state) { this.screen.draw(state); }

  // Height of the bed in the room, for the plane that hides what is not printed yet.
  get bedHeight() { return this.stand.getWorldPosition(V3(0, 0, 0)).y; }
}

/* ---------- X1C with AMS ---------- */

const XW = 3.89, XD = 3.89, XH = 4.36, NOZZLE = 2.88;
const AMS = { w: 3.68, d: 2.83, h: 2.24, rim: 1.24 };

export class X1C extends Printer {
  constructor() {
    super();
    this.name = 'X1C';
    this.size = V3(XW, XH + AMS.h, XD);
    this.shell();
    this.door();
    this.inside();
    this.touchscreen();
    this.ams();
    this.setGlow(0.5);
    this.rest();
  }

  shell() {
    const k = new Kit(), body = silver(), y0 = 0.12, h = XH - y0, r = 0.36, t = 0.07, f = XD / 2, s = XW / 2;
    // one sheet that goes round the sides and the back, open at the front
    const wrap = new THREE.Shape(), a = -1.72, b = 1.56;
    wrap.moveTo(a, -f); wrap.lineTo(-s + r, -f); wrap.absarc(-s + r, -f + r, r, -Math.PI / 2, -Math.PI, true);
    wrap.lineTo(-s, f - r); wrap.absarc(-s + r, f - r, r, Math.PI, Math.PI / 2, true);
    wrap.lineTo(s - r, f); wrap.absarc(s - r, f - r, r, Math.PI / 2, 0, true);
    wrap.lineTo(s, -f + r); wrap.absarc(s - r, -f + r, r, 0, -Math.PI / 2, true);
    wrap.lineTo(b, -f); wrap.lineTo(b, -f + t); wrap.lineTo(s - r, -f + t); wrap.absarc(s - r, -f + r, r - t, -Math.PI / 2, 0, false);
    wrap.lineTo(s - t, f - r); wrap.absarc(s - r, f - r, r - t, 0, Math.PI / 2, false);
    wrap.lineTo(-s + r, f - t); wrap.absarc(-s + r, f - r, r - t, Math.PI / 2, Math.PI, false);
    wrap.lineTo(-s + t, -f + r); wrap.absarc(-s + r, -f + r, r - t, Math.PI, Math.PI * 1.5, false);
    wrap.lineTo(a, -f + t); wrap.closePath();
    k.add(plate(wrap, h, 0.008, 20), body, 0, y0 + h / 2, 0, flat);
    k.add(block(b - a + 0.02, 0.56, t, 0.008), body, (a + b) / 2, XH - 0.28, f - t / 2);
    k.add(block(b - a + 0.02, 0.27, t, 0.008), body, (a + b) / 2, y0 + 0.135, f - t / 2);
    // the seam beside the round corner
    k.add(block(0.008, h - 0.02, 0.006, 0.002), paint('#8D9497', 0.6), s - r + 0.02, y0 + h / 2, f);
    k.add(plate(roundedShape(XW - 0.08, XD - 0.08, r - 0.04), 0.07, 0.01), dark(), 0, 0.09, 0, flat);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.add(turned([[0, 0], [0.13, 0], [0.15, 0.02], [0.15, 0.08], [0, 0.08]], 24), dark(), x * (s - 0.4), 0, z * (f - 0.4));
    // the black frame on top, and the glass with its little handle
    const ring = roundedShape(XW - 0.02, XD - 0.02, r);
    ring.holes.push(roundedHole(XW - 0.5, XD - 0.5, 0.16));
    k.add(plate(ring, 0.07, 0.014), black(), 0, XH + 0.02, 0, flat);
    k.add(turned([[0, 0], [0.13, 0], [0.16, 0.025], [0.16, 0.05], [0.14, 0.065], [0, 0.065]], 32), white(), 0.12, XH + 0.055, f - 0.42);
    k.build(this.group);
    solid(plate(roundedShape(XW - 0.44, XD - 0.44, 0.18), 0.03, 0.006), smoke(0.62), 0, XH + 0.05, 0, this.group).castShadow = false;
    const name = label('X1C', 0.42, 0.17, { weight: 600 });
    name.position.set(1.18, XH - 0.27, f + 0.004);
    this.group.add(name);
  }

  door() {
    this.hinge = new THREE.Group();
    this.hinge.position.set(-1.7, 2.1, XD / 2 - 0.015);
    const w = 3.24, h = 3.4, k = new Kit(), frame = roundedShape(w, h, 0.03);
    frame.holes.push(roundedHole(w - 0.26, h - 0.24, 0.02, 0.01));
    k.add(plate(frame, 0.035, 0.005), black(), w / 2, 0, 0);
    k.add(plate(roundedShape(0.4, 0.135, 0.066), 0.055, 0.016), metal('#C9CED0', 0.32), w - 0.06, 0.2, 0.045);
    for (const y of [-1, 1]) k.add(block(0.4, 0.07, 0.05, 0.012), dark(), 0.2, y * (h / 2 - 0.05), -0.03);
    k.build(this.hinge);
    const pane = solid(new THREE.PlaneGeometry(w - 0.24, h - 0.22), paint('#3B4448', 0.04, { transparent: true, opacity: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, side: THREE.DoubleSide }), w / 2 + 0.01, 0, 0.005, this.hinge);
    pane.castShadow = pane.receiveShadow = false;
    pane.renderOrder = 6;
    this.group.add(this.hinge);
  }

  openDoor(part) { this.hinge.rotation.y = -part * 1.95; }

  inside() {
    const k = new Kit(), wall = chamber(), d = dark(), s = steel(), f = XD / 2;
    k.add(block(XW - 0.3, XH - 0.3, 0.04, 0.005), wall, 0, 2.2, -f + 0.14);
    for (const x of [-1, 1]) k.add(block(0.04, XH - 0.3, XD - 0.36, 0.005), wall, x * (XW / 2 - 0.12), 2.2, 0);
    k.add(block(XW - 0.3, 0.04, XD - 0.3, 0.005), paint('#33383B', 0.85), 0, 0.2, 0);
    // chute and cable cover on the back wall
    k.add(block(0.62, 1.5, 0.16, 0.07, 0.2, 3), slate(), 0.42, 2.72, -f + 0.22);
    k.add(block(0.14, 3.6, 0.09, 0.03), d, 1.0, 2.1, -f + 0.19);
    // the fan of the left wall
    k.add(block(0.2, 1.35, 1.0, 0.09, 0.2, 3), d, -XW / 2 + 0.24, 1.75, -0.35);
    k.add(new THREE.TorusGeometry(0.29, 0.035, 10, 40), slate(), -XW / 2 + 0.35, 1.6, -0.35, [0, Math.PI / 2, 0]);
    for (let n = 0; n < 11; n++) k.add(block(0.02, 0.24, 0.05, 0.008), slate(), -XW / 2 + 0.345, 1.6 + Math.sin(n / 11 * 6.283) * 0.15, -0.35 + Math.cos(n / 11 * 6.283) * 0.15, [-n / 11 * 6.283 + 0.9, 0, 0]);
    // smooth rods and screws for the bed
    for (const [x, z] of [[-1.62, 0.75], [1.62, 0.75], [0, -1.62]]) {
      k.add(rod(0.05, 3.5), s, x, 2.0, z);
      k.add(rod(0.042, 3.3), s, x + (x ? 0 : 0.24), 1.95, z + (x ? -0.24 : 0));
      for (let n = 0; n < 40; n++) k.add(new THREE.TorusGeometry(0.043, 0.01, 5, 12), s, x + (x ? 0 : 0.24), 0.4 + n * 0.08, z + (x ? -0.24 : 0), [Math.PI / 2 + 0.12, 0, 0]);
      k.add(block(0.24, 0.14, 0.5, 0.03), d, x + (x ? 0 : 0.1), 0.3, z + (x ? -0.12 : 0));
    }
    // rods and belts of the head
    for (const x of [-1, 1]) {
      k.add(rod(0.045, 3.4, 'z'), s, x * 1.56, NOZZLE + 0.62, 0);
      k.add(block(0.02, 0.05, 3.3, 0.006), paint('#0C0D0E', 0.9), x * 1.68, NOZZLE + 0.72, 0);
    }
    k.build(this.group);
    this.bar = solid(block(0.92, 0.1, 0.09, 0.03), lit('#F6FAFF', 2), -1.2, 3.42, 1.05, this.group);
    this.bar.castShadow = false;
    this.light = new THREE.PointLight('#F3F8FF', 0, 6.2, 1.5);
    this.light.position.set(-0.55, 3.25, 1.2);
    this.group.add(this.light);

    this.bed = new THREE.Group();
    const b = new Kit();
    buildPlate(b, '#B58F52');
    b.add(block(2.68, 0.1, 2.64, 0.02), alloy(), 0, -0.076, 0);
    b.add(block(2.3, 0.1, 2.3, 0.04), d, 0, -0.18, 0);
    for (const x of [-1, 1]) { b.add(block(0.3, 0.12, 0.8, 0.03), d, x * 1.5, -0.2, 0.62); b.add(turned([[0, 0], [0.1, 0], [0.11, 0.02], [0.11, 0.08], [0, 0.08]], 20), d, x * 1.0, -0.33, 1.0); }
    b.add(block(0.5, 0.12, 0.5, 0.03), d, 0.1, -0.2, -1.42);
    b.build(this.bed);
    const volume = label('256 × 256 × 256 mm³', 1.1, 0.075, { ink: '#50585C', align: 'left', px: 420 });
    volume.position.set(-0.7, -0.077, 1.323);
    this.bed.add(volume, this.stand);
    this.group.add(this.bed);

    this.beam = new THREE.Group();
    const c = new Kit(), carbon = paint('#1D2022', 0.32, { clearcoat: 0.9, clearcoatRoughness: 0.15 });
    for (const y of [-0.075, 0.075]) c.add(rod(0.05, 3.1, 'x'), carbon, 0, y, 0);
    for (const x of [-1, 1]) c.add(block(0.26, 0.36, 0.42, 0.06, 0.2, 3), slate(), x * 1.53, 0, 0);
    c.build(this.beam);
    this.beam.position.y = NOZZLE + 0.62;

    // the head: a pale cover with a round fan, and a black foot
    this.head = new THREE.Group();
    const h = new Kit(), cover = paint('#C2C7C9', 0.48, { clearcoat: 0.2, clearcoatRoughness: 0.5 });
    h.add(block(0.66, 0.74, 0.5, 0.07, 0.2, 3), d, 0, 0.6, 0.02);
    h.add(block(0.6, 0.62, 0.16, 0.07, 0.2, 4), cover, 0, 0.68, 0.32);
    h.add(new THREE.TorusGeometry(0.17, 0.024, 10, 44), d, 0, 0.66, 0.4);
    h.add(rod(0.165, 0.01, 'z', 40), d, 0, 0.66, 0.398);
    for (let n = 0; n < 9; n++) h.add(block(0.12, 0.03, 0.01, 0.004), slate(), Math.cos(n / 9 * 6.283) * 0.088, 0.66 + Math.sin(n / 9 * 6.283) * 0.088, 0.406, [0, 0, n / 9 * 6.283 + 0.6]);
    h.add(rod(0.045, 0.02, 'z', 24), d, 0, 0.66, 0.41);
    h.add(block(0.64, 0.2, 0.5, 0.05, 0.2, 3), d, 0, 0.26, 0.1);
    h.add(block(0.4, 0.13, 0.3, 0.04), slate(), 0, 0.13, 0.08);
    h.add(rod(0.075, 0.05, 'y', 6), brass(), 0, 0.066, 0.08);
    h.add(rod(0.012, 0.042, 'y', 20, 0.055), brass(), 0, 0.021, 0.08);
    h.build(this.head);
    this.head.position.y = NOZZLE;
    this.group.add(this.beam, this.head);
  }

  nozzleTo(x, z, h) {
    this.head.position.x = x;
    this.head.position.z = z - 0.08;
    this.beam.position.z = z - 0.12;
    this.bed.position.y = Math.max(0.62, NOZZLE - h);
  }

  rest() { this.nozzleTo(1.05, -0.9, 1.5); }

  touchscreen() {
    const g = new THREE.Group(), k = new Kit();
    k.add(block(1.4, 0.8, 0.075, 0.036, 0.2, 3), black());
    k.add(block(0.9, 0.4, 0.2, 0.05, 0.2, 3), dark(), 0.1, -0.02, -0.11);
    k.add(rod(0.095, 0.1, 'x', 28), metal('#A9AFB2', 0.4), 0.74, -0.06, -0.04);
    k.build(g);
    this.screen = new Screen(1.26, 0.67);
    this.screen.mesh.position.z = 0.0385;
    g.add(this.screen.mesh);
    g.position.set(-1.27, XH - 0.13, XD / 2 + 0.2);
    g.rotation.set(-0.24, 0, 0.0);
    this.group.add(g);
    this.say({});
  }

  ams() {
    const g = this.top = new THREE.Group(), { w, d, h, rim } = AMS, k = new Kit(), f = d / 2;
    g.position.y = XH + 0.07;
    const grey = paint('#4A5054', 0.34, { clearcoat: 0.5, clearcoatRoughness: 0.2 });
    // the tub: grey round corners, a smoked window at the front
    k.add(plate(roundedShape(w - 0.24, d - 0.16, 0.16), 0.1, 0.02), dark(), 0, 0.05, 0, flat);
    for (const x of [-1, 1]) {
      const corner = new THREE.Shape(); // seen from above
      corner.moveTo(0, -f); corner.lineTo(-0.1, -f); corner.absarc(-0.1, -f + 0.14, 0.14, -Math.PI / 2, -Math.PI, true); corner.lineTo(-0.24, f - 0.14); corner.absarc(-0.1, f - 0.14, 0.14, Math.PI, Math.PI / 2, true);
      corner.lineTo(0, f); corner.lineTo(0, f - 0.05); corner.lineTo(-0.19, f - 0.05); corner.lineTo(-0.19, -f + 0.05); corner.lineTo(0, -f + 0.05); corner.closePath();
      k.add(plate(corner, rim - 0.12, 0.008, 12), grey, x < 0 ? -w / 2 + 0.24 : w / 2 - 0.24, 0.04 + (rim - 0.12) / 2, 0, x < 0 ? flat : [Math.PI / 2, 0, Math.PI]);
    }
    k.add(block(w - 0.46, rim - 0.18, 0.04, 0.01), dark(), 0, 0.1 + (rim - 0.18) / 2, -f + 0.04);
    const ring = roundedShape(w, d, 0.15);
    ring.holes.push(roundedHole(w - 0.3, d - 0.3, 0.06));
    k.add(plate(ring, 0.1, 0.015), black(), 0, rim - 0.04, 0, flat);
    // four feeders behind the window
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.825, z = f - 0.27;
      k.add(turned([[0, 0], [0.09, 0], [0.09, 0.12], [0.16, 0.12], [0.175, 0.14], [0.175, 0.55], [0.165, 0.57], [0, 0.57]], 32), paint('#B4B9BC', 0.42, { metalness: 0.4 }), x, 0.2, z);
      k.add(block(0.33, 0.32, 0.3, 0.03), dark(), x, 0.92, z);
      k.add(rod(0.035, 0.2, 'y', 16), brass(), x - 0.07, 0.92, z + 0.15);
      k.add(rod(0.05, 0.09, 'y', 6), brass(), x + 0.07, 0.95, z + 0.14);
      k.add(block(0.1, 0.05, 0.02, 0.008), paint('#A33A2C', 0.6), x + 0.12, 0.82, z + 0.16);
    }
    k.add(block(w - 0.6, 0.5, 0.05, 0.01), dark(), 0, 0.42, f - 0.55); // what the feeders stand on
    k.build(g);
    solid(new THREE.PlaneGeometry(w - 0.46, rim - 0.2), smoke(0.34), 0, 0.1 + (rim - 0.18) / 2, f - 0.01, g).castShadow = false;
    const name = label('AMS', 0.4, 0.13, { ink: '#EDF1EE', weight: 700 });
    name.position.set(1.33, rim - 0.24, f + 0.002);
    g.add(name);
    this.lamps = [0, 1, 2, 3].map(i => {
      const m = solid(block(0.36, 0.035, 0.012, 0.005), lit('#30363A', 0), (i - 1.5) * 0.825, 0.13, f + 0.004, g);
      m.castShadow = false;
      return m;
    });

    // the lid: a long arch that narrows a little towards the top
    const arch = [], n = 44;
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; arch.push(V2(Math.cos(a) * (f - 0.1), Math.sin(a) ** 0.82 * (h - rim))); }
    const position = [], index = [], half = y => (w / 2 - 0.09) - 0.13 * (y / (h - rim)) ** 2;
    for (const p of arch) for (const s of [-1, 1]) position.push(s * half(p.y), p.y, p.x);
    for (let i = 0; i < n; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const cover = new THREE.BufferGeometry();
    cover.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    cover.setIndex(index); cover.computeVertexNormals();
    const ends = new THREE.BufferGeometry(), ep = [], ei = [];
    for (const s of [-1, 1]) {
      const start = ep.length / 3;
      ep.push(s * half(0), 0, 0);
      for (const p of arch) ep.push(s * half(p.y), p.y, p.x);
      for (let i = 1; i <= n; i++) ei.push(start, start + i, start + i + 1);
    }
    ends.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3)); ends.setIndex(ei); ends.computeVertexNormals();
    const lid = this.lid = new THREE.Group();
    lid.position.y = rim + 0.012;
    for (const [geometry, opacity] of [[cover, 0.17], [ends, 0.3]]) {
      const m = new THREE.Mesh(geometry, paint('#4A5459', 0.06, { transparent: true, opacity, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false, side: THREE.DoubleSide }));
      m.renderOrder = 5;
      lid.add(m);
    }
    const e = new Kit(), ribs = black();
    for (const s of [-1, 1]) e.add(tube(arch.map(p => [s * half(p.y), p.y, p.x]), 0.014, 60, 6), ribs);
    e.add(block(0.32, 0.09, 0.07, 0.03, 0.2, 3), metal('#DDE1E2', 0.25), 0, 0.045, f - 0.085);
    e.build(lid);
    g.add(lid);
    this.group.add(g);
  }

  seat(i) { return { position: V3((i - 1.5) * 0.825, XH + 0.07 + 0.13, -0.2), angle: 0 }; }

  setLamps(colours) {
    this.lamps.forEach((m, i) => { m.material.color.set(colours[i] ?? '#30363A'); m.material.emissive.set(colours[i] ?? '#000000'); m.material.emissiveIntensity = colours[i] ? 1.1 : 0; });
  }

  setGlow(level) {
    this.light.intensity = 9 * level;
    this.bar.material.emissiveIntensity = 0.7 + 2.3 * level;
  }

  // The part that is looked at while it prints.
  get frame() { return new THREE.Box3(V3(-XW / 2, 0, -XD / 2), V3(XW / 2, XH + AMS.h, XD / 2)); }
}

/* ---------- A1 with AMS lite ---------- */

const BED = 0.96, PORTAL = -0.62, LITE = 3.72; // height of the bed, place of the columns, place of the AMS lite

export class A1 extends Printer {
  constructor() {
    super();
    this.name = 'A1';
    this.size = V3(7.1, 4.3, 4.1);
    this.base();
    this.makeBed();
    this.portal();
    this.gantryAndHead();
    this.touchscreen();
    this.lite();
    this.cables();
    this.setGlow(0.5);
    this.rest();
  }

  base() {
    const k = new Kit(), w = white(), f = 2.05;
    k.add(block(3.1, 0.42, 4.0, 0.13, 0.2, 4), w, 0, 0.35, 0);
    k.add(plate(roundedShape(2.96, 3.86, 0.14), 0.1, 0.02), dark(), 0, 0.1, 0, flat);
    k.add(block(4.02, 0.4, 0.72, 0.12, 0.2, 4), w, 0, 0.32, PORTAL);
    k.add(plate(roundedShape(3.9, 0.62, 0.12), 0.08, 0.02), dark(), 0, 0.09, PORTAL, flat);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.add(turned([[0, 0], [0.15, 0], [0.16, 0.02], [0.16, 0.06], [0, 0.06]], 24), dark(), x * 1.25, 0, z * 1.65);
    // the rail where the bed slides
    k.add(block(0.62, 0.05, 3.5, 0.015), dark(), 0, 0.565, 0);
    k.add(block(0.2, 0.09, 3.6, 0.02), steel(), 0, 0.6, 0);
    for (const x of [-0.62, 0.62]) k.add(block(0.05, 0.012, 1.2, 0.005), paint('#9CA2A5', 0.6), x, 0.562, 1.2);
    // slots for the air, and the slot of the card
    for (let n = 0; n < 6; n++) for (let j = 0; j < 4; j++) k.add(block(0.006, 0.022, 0.05, 0.002), dark(), 1.553, 0.28 + j * 0.055, 0.9 + n * 0.075);
    k.add(block(0.2, 0.022, 0.01, 0.004), dark(), 0.7, 0.33, f - 0.047);
    k.build(this.group);
  }

  makeBed() {
    this.bed = new THREE.Group();
    const k = new Kit();
    buildPlate(k, '#3A3F42');
    k.add(block(2.68, 0.085, 2.68, 0.025, 0.2, 3), alloy(), 0, -0.07, 0);
    k.add(block(2.3, 0.07, 2.2, 0.03), dark(), 0, -0.15, 0);
    k.add(block(0.9, 0.12, 1.3, 0.04), slate(), 0, -0.23, 0);
    k.add(block(0.42, 0.05, 0.12, 0.02), white(), 0, 0.012, -1.42); // wiper for the nozzle
    k.build(this.bed);
    const volume = label('256 × 256 mm', 0.7, 0.06, { ink: '#50585C', align: 'left', px: 420 });
    volume.position.set(-0.85, -0.07, 1.3405);
    this.bed.add(volume, this.stand);
    this.bed.position.y = BED;
    this.group.add(this.bed);
  }

  portal() {
    const k = new Kit(), a = alloy(), g = slate();
    for (const s of [-1, 1]) {
      k.add(block(0.54, 3.3, 0.44, 0.07, 0.2, 4), a, s * 1.72, 2.4, PORTAL);
      k.add(block(0.03, 3.1, 0.16, 0.006), dark(), s * 1.446, 2.4, PORTAL + 0.04);
      k.add(block(0.024, 3.0, 0.07, 0.006), steel(), s * 1.436, 2.4, PORTAL + 0.04);
      k.add(block(0.62, 0.52, 0.54, 0.09, 0.2, 4), g, s * 1.72, 0.74, PORTAL);
      k.add(block(0.6, 0.27, 0.5, 0.1, 0.2, 4), g, s * 1.7, 4.14, PORTAL);
      k.add(block(0.34, 0.24, 0.47, 0.03, 0.2, 3), g, s * 1.44, 4.15, PORTAL);
      for (let n = 0; n < 5; n++) k.add(rod(0.022, 0.008, 'z', 14), dark(), s * 1.72, 1.3 + n * 0.55, PORTAL + 0.22);
    }
    k.add(block(2.9, 0.21, 0.4, 0.05, 0.2, 4), a, 0, 4.15, PORTAL);
    k.build(this.group);
  }

  gantryAndHead() {
    // the beam that goes up and down; y = 0 is the tip of the nozzle
    this.beam = new THREE.Group();
    const k = new Kit(), a = alloy(), g = slate(), w = white(), z = PORTAL + 0.42;
    k.add(block(4.0, 0.27, 0.16, 0.025), a, 0, 0.68, z);
    k.add(block(3.86, 0.1, 0.05, 0.01), steel(), 0, 0.68, z + 0.1);
    for (let n = 0; n < 15; n++) k.add(rod(0.022, 0.006, 'z', 14), dark(), -1.75 + n * 0.25, 0.68, z + 0.127);
    k.add(block(3.7, 0.03, 0.06, 0.006), paint('#0C0D0E', 0.9), 0, 0.84, z);
    for (const s of [-1, 1]) k.add(block(0.5, 0.36, 0.2, 0.04, 0.2, 3), g, s * 1.72, 0.68, z - 0.14);
    // left end, with the arm that cleans the nozzle
    k.add(block(0.26, 0.36, 0.32, 0.05, 0.2, 3), g, -2.12, 0.68, z);
    k.add(block(0.12, 0.44, 0.16, 0.035, 0.2, 3), g, -2.1, 0.32, z + 0.02, [0, 0, 0.16]);
    k.add(block(0.5, 0.13, 0.34, 0.04, 0.2, 3), g, -1.98, 0.08, z + 0.12);
    k.add(block(0.2, 0.05, 0.24, 0.02), dark(), -1.86, 0.16, z + 0.12);
    // right end: the box of the motor
    k.add(block(0.88, 0.62, 0.62, 0.07, 0.2, 4), w, 2.2, 0.66, z + 0.06);
    k.add(block(0.4, 0.09, 0.09, 0.04, 0.2, 3), w, 1.72, 1.02, z - 0.02);
    k.add(turned([[0, 0], [0.055, 0], [0.055, 0.08], [0.035, 0.1], [0, 0.1]], 20), dark(), 2.42, 0.96, z - 0.05);
    k.add(rod(0.05, 0.02, 'x', 24), dark(), 2.645, 0.8, z + 0.1);
    k.build(this.beam);
    const name = label('A1', 0.27, 0.15, { weight: 650 });
    name.position.set(2.42, 0.8, z + 0.373);
    this.beam.add(name);

    this.head = new THREE.Group();
    const h = new Kit(), hz = z + 0.36;
    h.add(block(0.52, 0.66, 0.3, 0.05, 0.2, 3), w, 0, 0.72, hz);
    h.add(block(0.5, 0.62, 0.05, 0.022, 0.2, 3), paint('#D2D6D5', 0.46, { clearcoat: 0.35, clearcoatRoughness: 0.35 }), 0, 0.74, hz + 0.155);
    for (const x of [-1, 1]) for (const y of [0.5, 0.98]) h.add(rod(0.022, 0.012, 'z', 6), slate(), x * 0.2, y, hz + 0.184);
    h.add(rod(0.11, 0.02, 'z', 36), dark(), 0, 0.7, hz + 0.182);
    h.add(new THREE.TorusGeometry(0.1, 0.018, 10, 36), dark(), 0, 0.7, hz + 0.192);
    h.add(new THREE.TorusGeometry(0.056, 0.013, 8, 28), brass(), 0, 0.7, hz + 0.196);
    for (let n = 0; n < 3; n++) h.add(rod(0.015, 0.014, 'z', 14), brass(), Math.cos(n * 2.094 + 0.5) * 0.028, 0.7 + Math.sin(n * 2.094 + 0.5) * 0.028, hz + 0.196);
    // the motor behind, open like a frame
    h.add(block(0.5, 0.5, 0.2, 0.04), dark(), 0.02, 0.76, z - 0.02);
    h.add(block(0.34, 0.42, 0.44, 0.05, 0.2, 3), w, 0.36, 0.96, hz - 0.1);
    h.add(block(0.045, 0.4, 0.09, 0.02), w, 0.31, 0.62, hz + 0.1, [0, 0, -0.06]);
    // fan ducts and hot end
    h.add(block(0.4, 0.2, 0.26, 0.04), dark(), 0, 0.31, hz - 0.02);
    for (const s of [-1, 1]) { // two boots that blow air on the print
      h.add(block(0.15, 0.3, 0.3, 0.05, 0.2, 4), slate(), s * 0.17, 0.24, hz - 0.02, [0, 0, s * 0.22]);
      h.add(block(0.25, 0.12, 0.36, 0.055, 0.2, 4), slate(), s * 0.215, 0.1, hz + 0.02, [0, s * 0.12, 0]);
      h.add(block(0.02, 0.05, 0.2, 0.008), dark(), s * 0.092, 0.075, hz + 0.02);
    }
    h.add(block(0.15, 0.13, 0.14, 0.025), dark(), 0, 0.15, hz);
    h.add(rod(0.06, 0.05, 'y', 6), brass(), 0, 0.064, hz);
    h.add(rod(0.012, 0.042, 'y', 20, 0.05), brass(), 0, 0.021, hz);
    // the hub where the four tubes come in
    h.add(turned([[0, 0], [0.09, 0], [0.1, 0.02], [0.1, 0.4], [0.085, 0.43], [0, 0.43]], 28), w, 0, 1.04, hz - 0.02);
    for (let n = 0; n < 4; n++) h.add(rod(0.024, 0.06, 'y', 12), slate(), (n % 2 ? 1 : -1) * 0.038, 1.49, hz - 0.02 + (n < 2 ? 1 : -1) * 0.038);
    h.add(turned([[0, 0], [0.09, 0], [0.09, 0.08], [0.05, 0.13], [0, 0.13]], 20), dark(), 0.34, 1.17, hz - 0.12);
    h.build(this.head);
    this.beam.add(this.head);
    this.group.add(this.beam);
    this.tipZ = hz;
    this.light = new THREE.PointLight('#FFF6E6', 0, 3.4, 1.6);
    this.light.position.set(0, 1.2, hz + 0.9);
    this.beam.add(this.light);
  }

  touchscreen() {
    const g = new THREE.Group(), k = new Kit();
    k.add(block(1.12, 0.74, 0.1, 0.048, 0.2, 4), white());
    k.add(block(1.02, 0.64, 0.02, 0.008), black(), 0, 0, 0.046);
    k.add(block(0.5, 0.34, 0.3, 0.06, 0.2, 3), white(), -0.2, -0.12, -0.16);
    k.build(g);
    this.screen = new Screen(0.92, 0.55, 400);
    this.screen.mesh.position.z = 0.0575;
    g.add(this.screen.mesh);
    g.position.set(1.98, 0.76, 1.66); // out of the way of the bed
    solid(block(0.9, 0.2, 0.42, 0.07, 0.2, 3), white(), 1.72, 0.42, 1.4, this.group);
    g.rotation.set(-0.72, 0.0, 0);
    this.group.add(g);
    this.say({});
  }

  lite() {
    const g = this.side = new THREE.Group(), k = new Kit(), w = white(), s = slate(), d = dark();
    g.position.set(LITE, 0, 0);
    // seen from the side: two round ends, the back one higher, and a notch for the stand
    const back = V2(-1.19, 2.6), front = V2(1.19, 1.35), r = 0.82, along = front.clone().sub(back), tilt = Math.atan2(along.y, along.x), n = V2(-Math.sin(tilt), Math.cos(tilt));
    const at = (t, out) => back.clone().addScaledVector(along, t).addScaledVector(n, out);
    const body = new THREE.Shape();
    body.absarc(back.x, back.y, r, tilt + Math.PI / 2, tilt + Math.PI * 1.5, false);
    const [b0, b1, b2, b3] = [at(0.22, -r), at(0.36, -0.42), at(0.64, -0.42), at(0.78, -r)];
    body.lineTo(b0.x, b0.y); body.bezierCurveTo(b0.x + 0.12, b0.y + 0.02, b1.x - 0.12, b1.y + 0.06, b1.x, b1.y); body.lineTo(b2.x, b2.y); body.bezierCurveTo(b2.x + 0.12, b2.y - 0.06, b3.x - 0.12, b3.y + 0.05, b3.x, b3.y);
    body.absarc(front.x, front.y, r, tilt - Math.PI / 2, tilt + Math.PI / 2, false);
    body.closePath();
    k.add(plate(body, 0.38, 0.09, 40), w, 0, 0, 0, [0, -Math.PI / 2, 0]);
    // the stand: a leaning column and two feet that open to the front
    const leg = new THREE.Shape(), q = [at(0.36, -0.46), at(0.6, -0.46)];
    leg.moveTo(q[0].x, q[0].y); leg.lineTo(q[1].x, q[1].y); leg.quadraticCurveTo(-0.02, 1.0, 0.05, 0.5); leg.lineTo(0.05, 0.03); leg.lineTo(-1.15, 0.03); leg.quadraticCurveTo(-0.9, 0.7, q[0].x, q[0].y);
    k.add(plate(leg, 0.24, 0.05, 24), s, 0, 0, 0, [0, -Math.PI / 2, 0]);
    for (const x of [-1, 1]) {
      const foot = new THREE.Shape(); // from above: x to the side, y to the front
      foot.moveTo(0, -1.15); foot.lineTo(0.34, -1.1); foot.quadraticCurveTo(0.46, -0.5, 0.62, 0.1); foot.lineTo(1.0, 1.42); foot.quadraticCurveTo(0.96, 1.56, 0.78, 1.52); foot.lineTo(0.36, 0.42); foot.quadraticCurveTo(0.22, 0.14, 0, 0.1); foot.closePath();
      k.add(plate(foot, 0.13, 0.04, 16), s, 0, 0.075, 0, x > 0 ? [Math.PI / 2, 0, 0] : [Math.PI / 2, Math.PI, 0]);
      // holders for the spools
      for (const c of [back, front]) {
        k.add(rod(0.3, 0.05, 'x', 40), w, x * 0.21, c.y, c.x);
        k.add(turned([[0, 0], [0.235, 0], [0.24, 0.1], [0.225, 0.62], [0.17, 0.76], [0.13, 0.79], [0, 0.79]], 40), w, x * 0.22, c.y, c.x, [0, 0, -x * Math.PI / 2]);
        for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; k.add(block(0.72, 0.05, 0.12, 0.02), s, x * 0.6, c.y + Math.cos(a) * 0.232, c.x + Math.sin(a) * 0.232, [a, 0, x * -0.04]); }
        k.add(rod(0.11, 0.03, 'x', 32), s, x * 1.015, c.y, c.x);
      }
    }
    k.build(g);
    // the feeders: pairs of drums on top, tilted with the body, and the funnels before them
    this.feeders = new THREE.Group();
    const m = at(0.5, r - 0.12), e = new Kit(), clear = paint('#4B4038', 0.12, { transparent: true, opacity: 0.72, clearcoat: 1, clearcoatRoughness: 0.05 });
    e.add(block(0.34, 0.66, 0.4, 0.14, 0.2, 4), w, 0, 0.28, -0.05);
    for (const x of [-1, 1]) {
      e.add(block(0.46, 0.5, 0.36, 0.05), s, x * 0.58, 0.26, -0.1);
      for (const [dx, dz] of [[0.42, -0.16], [0.79, 0.0]]) {
        e.add(turned([[0, -0.06], [0.2, -0.06], [0.215, -0.04], [0.215, 0.7], [0.2, 0.72], [0, 0.72]], 36), s, x * dx, 0, dz);
        e.add(turned([[0.0, 0], [0.165, 0], [0.165, 0.014], [0, 0.014]], 32), d, x * dx, 0.718, dz);
      }
      e.add(block(0.32, 0.36, 0.3, 0.07, 0.2, 4), clear, x * 0.44, 0.12, 0.3);
      e.add(rod(0.06, 0.05, 'z', 22), metal('#E0B038', 0.3), x * 0.44, 0.12, 0.47);
      for (const [dx, dz] of [[0.36, 0.26], [0.53, 0.3]]) { e.add(rod(0.05, 0.08, 'y', 6), brass(), x * dx, 0.34, dz); e.add(rod(0.032, 0.12), d, x * dx, 0.42, dz); }
    }
    e.build(this.feeders);
    [1, 2, 3, 4].forEach((number, i) => {
      const [dx, dz] = [[-0.79, 0], [-0.42, -0.16], [0.42, -0.16], [0.79, 0]][i], tag = label(String(number), 0.16, 0.18, { ink: '#F1F4F2', weight: 700 });
      tag.rotation.x = -Math.PI / 2; tag.position.set(dx, 0.734, dz);
      this.feeders.add(tag);
    });
    this.feeders.position.set(0, m.y, m.x);
    this.feeders.rotation.x = -tilt * 0.9;
    g.add(this.feeders);
    // the light of each funnel
    this.lamps = [-0.53, -0.36, 0.36, 0.53].map(x => { const o = solid(block(0.05, 0.09, 0.012, 0.005), lit('#30363A', 0), x, 0.06, 0.457, this.feeders); o.castShadow = false; return o; });
    this.group.add(g);
    this.places = [[-0.63, front], [-0.63, back], [0.63, back], [0.63, front]];
    this.group.updateMatrixWorld(true);
    this.exits = [-0.53, -0.36, 0.36, 0.53].map((x, i) => this.group.worldToLocal(this.feeders.localToWorld(V3(x, 0.46, i === 0 || i === 3 ? 0.3 : 0.26))));
  }

  // It holds a spool by its hole, so the place depends on how big the spool is.
  seat(i, radius = 1) { const [x, c] = this.places[i]; return { position: V3(LITE + x, c.y - radius, c.x), angle: 0 }; }

  cables() {
    this.tubes = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.BufferGeometry(), paint('#EEF1EE', 0.3, { transparent: true, opacity: 0.86 })); m.castShadow = true; this.group.add(m); return m; });
    this.cable = new THREE.Mesh(new THREE.BufferGeometry(), dark());
    this.cable.castShadow = true;
    this.clip = solid(block(0.14, 0.09, 0.2, 0.03), slate(), 0, 0, 0, this.group);
    this.group.add(this.cable);
    const k = new Kit(); // the one that goes down from the motor box to the base
    k.build(this.group);
    this.drop = new THREE.Mesh(new THREE.BufferGeometry(), dark());
    this.drop.castShadow = true;
    this.group.add(this.drop);
  }

  setTubes(colours) { this.tubes.forEach((m, i) => { m.material = colours[i] ? paint(colours[i], 0.3, { transparent: true, opacity: 0.9 }) : paint('#EEF1EE', 0.3, { transparent: true, opacity: 0.86 }); }); }

  nozzleTo(x, z, h) {
    const y = BED + h, tip = this.tipZ;
    this.head.position.x = x;
    this.light.position.x = x;
    this.beam.position.y = y;
    this.bed.position.z = tip - z;
    // the tubes: up from the hub, tied together, and down to the feeders
    const hub = V3(x, y + 1.52, tip - 0.02), knot = V3(x + 0.62, y + 2.42, tip - 0.12);
    this.clip.position.copy(knot);
    this.clip.rotation.z = 0.6;
    this.tubes.forEach((m, i) => {
      const end = this.exits[i], dx = (i % 2 ? 1 : -1) * 0.036, dz = (i < 2 ? 1 : -1) * 0.036;
      const top = V3(THREE.MathUtils.lerp(knot.x, end.x, 0.42), Math.max(knot.y, end.y + 1.4) + 0.3 + i * 0.05, (knot.z + end.z) / 2);
      m.geometry.dispose();
      m.geometry = tube([[hub.x + dx, hub.y, hub.z + dz], [hub.x + dx + 0.05, hub.y + 0.42, hub.z + dz], [knot.x, knot.y + dx, knot.z + dz], top.toArray(), [THREE.MathUtils.lerp(top.x, end.x, 0.72), THREE.MathUtils.lerp(top.y, end.y, 0.34), THREE.MathUtils.lerp(top.z, end.z, 0.7)], end.toArray()], 0.026, 44, 8);
    });
    this.cable.geometry.dispose();
    this.cable.geometry = tube([[x + 0.34, y + 1.28, tip - 0.12], [x + 0.36, y + 1.8, tip - 0.16], [THREE.MathUtils.lerp(x + 0.36, 2.42, 0.42), y + 2.32, PORTAL + 0.4], [2.36, y + 1.95, PORTAL + 0.37], [2.42, y + 1.04, PORTAL + 0.37]], 0.03, 40, 8);
    this.drop.geometry.dispose();
    this.drop.geometry = tube([[2.42, y + 0.36, PORTAL + 0.34], [2.44, y * 0.55 + 0.5, PORTAL + 0.3], [2.5, 0.42, PORTAL + 0.22], [2.32, 0.12, PORTAL + 0.1], [2.0, 0.16, PORTAL]], 0.045, 36, 8);
  }

  rest() { this.nozzleTo(-0.7, 0.3, 1.75); }

  setLamps(colours) {
    this.lamps.forEach((m, i) => { m.material.color.set(colours[i] ?? '#30363A'); m.material.emissive.set(colours[i] ?? '#000000'); m.material.emissiveIntensity = colours[i] ? 1.3 : 0; });
    this.setTubes(colours);
  }

  setGlow(level) { this.light.intensity = 2.2 * level; }
  openDoor() {}

  get frame() { return new THREE.Box3(V3(-2.35, 0, -2), V3(LITE + 1.04, 4.9, 2)); }
}
