// The vacuum bag of a spool that was never opened: a clear film that is tight on the
// reel, sinks in its windows and in the hole, and ends in a flat seam on top.
import * as THREE from 'three';
import { rng } from './textures.js';

const HALF = 0.335, TAU = Math.PI * 2, { smoothstep, lerp, clamp } = THREE.MathUtils;
const angleGap = (a, b) => Math.abs(((a - b) % TAU + TAU * 1.5) % TAU - Math.PI);

// The outline of the film from the middle of one side to the middle of the other.
const outline = (() => {
  const side = [[0.0, 0.17], [0.13, 0.165], [0.225, 0.1], [0.262, 0.03], [0.3, -0.006], [0.42, -0.007], [0.6, -0.006], [0.8, -0.006], [0.95, -0.007], [0.995, -0.004], [1.012, 0.02], [1.012, 0.055], [0.998, 0.1], [0.972, 0.2]];
  const points = [...side.map(([r, deep]) => [-(HALF - deep), r]), [0, 0.962], ...side.toReversed().map(([r, deep]) => [HALF - deep, r])];
  return new THREE.CatmullRomCurve3(points.map(([x, r]) => new THREE.Vector3(x, r, 0)), false, 'centripetal');
})();

const pleats = (() => {
  const random = rng(29);
  return Array.from({ length: 46 }, (_, k) => ({
    at: (k + random() * 0.9) / 46 * TAU, high: lerp(0.006, 0.026, random() ** 1.6), wide: lerp(0.014, 0.05, random()), lean: (random() - 0.5) * 0.36,
    from: lerp(0.52, 0.93, random()), across: random() < 0.6, side: random() < 0.5 ? -1 : 1,
  }));
})();
const rays = (() => { const random = rng(7); return Array.from({ length: 15 }, (_, k) => ({ at: (k + random()) / 15 * TAU, high: lerp(0.004, 0.012, random()), wide: lerp(0.05, 0.13, random()), to: lerp(0.36, 0.62, random()) })); })();

// How far the film stands out at an angle, for a point of the outline, and how white
// it is there: thin plastic turns white where it is folded.
function relief(angle, x, r) {
  const flat = Math.abs(x) > HALF - 0.012 && r < 0.99, s = Math.sign(x);
  let out = 0, white = 0.1 * smoothstep(r, 0.93, 1);
  if (flat) {
    for (let k = 1; k < 6; k++) { // the windows of the reel
      const gap = angleGap(angle, -Math.PI / 2 + k * Math.PI / 3) * 0.7;
      const sunk = smoothstep(0.31 - gap, 0, 0.075) * smoothstep(r, 0.47, 0.56) * smoothstep(0.875 - r, 0, 0.09);
      out -= 0.026 * sunk;
      white += sunk * (1 - sunk) * 0.9;
    }
    for (const w of rays) {
      const fold = Math.exp(-((angleGap(angle, w.at + s) / w.wide * r * 2.4) ** 2)) * smoothstep(r, 0.26, 0.33) * smoothstep(w.to - r, 0, 0.16);
      out += w.high * fold;
      white += fold * 0.3;
    }
  }
  for (const w of pleats) {
    if (!w.across && s !== w.side && Math.abs(x) > 0.06) continue;
    const gap = angleGap(angle, w.at + w.lean * x) / w.wide;
    if (gap > 3) continue;
    const fold = Math.exp(-gap * gap) * (flat ? smoothstep(r, w.from, 1) : smoothstep(r, 0.9, 1) * 0.6 + 0.4);
    out += w.high * fold;
    white += fold * w.high * 22;
  }
  return [out, Math.min(white, 1)];
}

function shell(around, along) {
  const n = around + 1, position = new Float32Array(n * (along + 1) * 3), uv = new Float32Array(n * (along + 1) * 2), haze = new Float32Array(n * (along + 1)), index = [];
  const line = outline.getSpacedPoints(along), long = outline.getLength();
  line.forEach((p, j) => {
    const a = line[Math.max(0, j - 1)], b = line[Math.min(along, j + 1)], nx = -(b.y - a.y), nr = b.x - a.x, size = Math.hypot(nx, nr) || 1;
    for (let i = 0; i < n; i++) {
      const angle = -Math.PI / 2 + i / around * TAU, [d, white] = j === 0 || j === along ? [0, 0] : relief(angle, p.x, p.y), r = p.y + nr / size * d, k = j * n + i;
      haze[k] = white;
      position.set([p.x + nx / size * d, Math.sin(angle) * r, Math.cos(angle) * r], k * 3);
      uv.set([i / around * 2, j / along * long * 0.42], k * 2);
      if (i < around && j < along) index.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('haze', new THREE.BufferAttribute(haze, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  const normal = g.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let j = 0; j <= along; j++) { // the two ends meet at the bottom
    v.fromBufferAttribute(normal, j * n).add(w.fromBufferAttribute(normal, j * n + around)).normalize();
    normal.setXYZ(j * n, v.x, v.y, v.z); normal.setXYZ(j * n + around, v.x, v.y, v.z);
  }
  return g;
}

// The part above the spool, where both sides of the bag come together in a seam.
const TOP = 1.215, WIDE = 0.86;
function seam(across, up) {
  const random = rng(53), waves = Array.from({ length: 7 }, () => [lerp(4, 19, random()), random() * TAU, random()]);
  const position = [], uv = [], haze = [], index = [];
  for (const s of [-1, 1]) {
    const start = position.length / 3;
    for (let i = 0; i <= across; i++) {
      const z = lerp(-WIDE, WIDE, i / across), low = Math.sqrt(1.02 - z * z), curl = waves.reduce((sum, [f, p, a]) => sum + Math.sin(z * f + p) * a, 0) * 0.011;
      const drop = 0.05 * smoothstep(Math.abs(z), WIDE - 0.16, WIDE) + Math.abs(curl) * 0.4;
      for (let j = 0; j <= up; j++) {
        const t = j / up, y = lerp(low, TOP - drop, t ** 1.15), band = smoothstep(y, TOP - 0.1, TOP - 0.085);
        const x = s * (HALF * (1 - t) ** 3.4 * (1 - 0.5 * Math.abs(z) / WIDE) + 0.004) + curl * smoothstep(t, 0.15, 1) * 1.6 + band * Math.sin(y * 210) * 0.0025;
        position.push(x, y, z);
        uv.push(z * 0.42, y * 0.6);
        haze.push(band * 0.5 + 0.16 * t + Math.abs(curl) * 14 * t);
        if (i < across && j < up) { const k = start + i * (up + 1) + j, m = k + up + 1; if (s > 0) index.push(k, k + 1, m, k + 1, m + 1, m); else index.push(k, m, k + 1, k + 1, m, m + 1); }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('haze', new THREE.Float32BufferAttribute(haze, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function merged(a, b) {
  const g = new THREE.BufferGeometry(), n = a.attributes.position.count;
  for (const name of ['position', 'normal', 'uv', 'haze']) g.setAttribute(name, new THREE.Float32BufferAttribute([...a.attributes[name].array, ...b.attributes[name].array], a.attributes[name].itemSize));
  g.setIndex([...a.index.array, ...Array.from(b.index.array, i => i + n)]);
  return g;
}

// The film is worked out for the usual reel. For another size its rings go where they are in
// that one: the hole, both ends of the windows, and the edge.
function fitted(usual, { radius, hole, core, width }) {
  const start = Math.min(core + 0.08, radius * 0.9), from = [0, 0.275, 0.5, 0.845, 1], to = [0, hole, start, Math.max(start, radius - 0.155), radius];
  const g = usual.clone(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getY(i), p.getZ(i)), k = from.findIndex(v => v > r);
    const wanted = k < 0 ? r * radius : lerp(to[k - 1], to[k], (r - from[k - 1]) / (from[k] - from[k - 1])), by = r ? wanted / r : 1;
    p.setXYZ(i, p.getX(i) * width / (HALF * 2), p.getY(i) * by, p.getZ(i) * by);
  }
  return g;
}

const made = new Map();
const kept = (key, make) => made.get(key) ?? made.set(key, make()).get(key);
const bagGeometry = (fine, shape) => kept(`${fine} ${shape.key}`, () => fitted(kept(fine, () => (fine ? merged(shell(540, 110), seam(150, 26)) : merged(shell(216, 48), seam(56, 10)))), shape));

// Creases that go in every direction and meet in sharp edges, as in thin plastic. The
// colours hold the direction of the film, and the alpha how white it is on the edges.
let creases = null;
function creaseMap(size = 512) {
  if (creases) return creases;
  const random = rng(17), folds = Array.from({ length: 13 }, () => { const x = Math.round(lerp(-7, 7, random())), y = Math.round(lerp(1, 8, random())); return [x, y, random(), 1 / Math.hypot(x, y) ** 1.1]; });
  const high = new Float32Array(size * size), pixels = new Uint8Array(size * size * 4), v = new THREE.Vector3();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (const [a, b, p, k] of folds) { const t = (((a * x + b * y) / size + p) % 1 + 1) % 1; high[y * size + x] += Math.abs(t - 0.5) * k; }
  const at = (x, y) => high[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    v.set((at(x - 1, y) - at(x + 1, y)) * size * 0.05, (at(x, y - 1) - at(x, y + 1)) * size * 0.05, 1).normalize();
    const bend = Math.abs(at(x - 2, y) + at(x + 2, y) + at(x, y - 2) + at(x, y + 2) - 4 * at(x, y)) * size * 0.2;
    pixels.set([(v.x * 0.5 + 0.5) * 255, (v.y * 0.5 + 0.5) * 255, (v.z * 0.5 + 0.5) * 255, clamp(bend, 0, 1) * 255], (y * size + x) * 4);
  }
  creases = new THREE.DataTexture(pixels, size, size);
  creases.wrapS = creases.wrapT = THREE.RepeatWrapping;
  creases.magFilter = THREE.LinearFilter;
  creases.minFilter = THREE.LinearMipmapLinearFilter;
  creases.generateMipmaps = true;
  creases.anisotropy = 8;
  creases.needsUpdate = true;
  return creases;
}

// Only its reflections and the white of the folds are seen, on top of what is behind.
function film() {
  const show = { value: 1 }, material = new THREE.MeshPhysicalMaterial({
    roughness: 0.15, specularColor: new THREE.Color(5, 5, 5), normalMap: creaseMap(), normalScale: new THREE.Vector2(0.62, 0.62),
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.show = show;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float haze; varying float vHaze;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHaze = haze;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float show; varying float vHaze;')
      .replace('#include <color_fragment>', `float edge = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition)));
        float white = clamp(vHaze * .55 + texture2D(normalMap, vNormalMapUv).a * .045 + edge * edge * .32, 0., 1.);
        diffuseColor = vec4(vec3(white * .6 + .01), .03 + white * .5);`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor *= show;');
  };
  material.customProgramCacheKey = () => 'film';
  material.userData.show = show;
  return material;
}

let shared = null;
export class Bag {
  constructor(shape) {
    this.shape = shape;
    this.mesh = new THREE.Mesh(bagGeometry(false, shape), shared ??= film());
    this.mesh.renderOrder = 6;
    this.mesh.receiveShadow = true;
  }

  setDetail(on) { this.mesh.geometry = bagGeometry(on, this.shape); }

  // Takes the bag off: air comes in, and it slides up and away. From 0 (on) to 1 (off).
  slip(t) {
    if (t > 0 && this.mesh.material === shared) this.mesh.material = film();
    else if (t === 0 && this.mesh.material !== shared) { this.mesh.material.dispose(); this.mesh.material = shared; }
    const air = smoothstep(t, 0, 0.3), up = smoothstep(t, 0.22, 1);
    this.mesh.scale.set(1 + air * 0.16, 1 + air * 0.035, 1 + air * 0.05);
    this.mesh.position.y = up * 1.5;
    if (t > 0) this.mesh.material.userData.show.value = clamp(1 - (up - 0.45) / 0.5, 0, 1);
    this.mesh.visible = t < 1;
  }

  dispose() {
    this.mesh.removeFromParent();
    if (this.mesh.material !== shared) this.mesh.material.dispose();
  }
}
