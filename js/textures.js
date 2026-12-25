// Textures drawn by code, so the page has no image files to load.
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = t => t * t * (3 - 2 * t);
const step = (a, b, v) => smooth(clamp((v - a) / (b - a)));

// Smooth noise in 0..1 that repeats every `nx` by `ny` cells.
export function noise(nx, ny, seed = 1) {
  const random = rng(seed), grid = Float32Array.from({ length: nx * ny }, random);
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
    const at = (i, j) => grid[mod(j, ny) * nx + mod(i, nx)];
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
    const low = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
    return top + (low - top) * fy;
  };
}

function dataTexture(data, w, h, srgb) {
  const texture = new THREE.DataTexture(data, w, h);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function canvasTexture(w, h, draw, { srgb = true, repeat = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

/* ---------- wound thread ---------- */

export const TURNS = 32;
const lane = noise(TURNS, 1, 5);

// Where a point of the wound surface falls: u goes along the thread, v across the
// turns. Once per lap every turn steps over to the next lane, as on a real spool.
function winding(u, v) {
  let t = v * TURNS + step(0.58, 0.72, u);
  t += (lane(t - u, 0) - 0.5) * 0.34;
  return { turn: Math.floor(t), across: (t - Math.floor(t)) * 2 - 1 };
}

const toByte = linear => Math.round(255 * clamp(linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055));

let normals = null;
export function windingNormals() {
  if (normals) return normals;
  const w = 128, h = 1024, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const { across } = winding(x / w, y / h), slope = across * 0.88, i = (y * w + x) * 4;
    data[i] = 128;
    data[i + 1] = Math.round(127.5 + 127.5 * slope);
    data[i + 2] = Math.round(127.5 + 127.5 * Math.sqrt(1 - slope * slope));
    data[i + 3] = 255;
  }
  normals = dataTexture(data, w, h, false);
  return normals;
}

// The colour of the wound surface. `paint(u, v, across, turn)` gives linear RGB; the
// gaps between turns are darkened here.
export function windingColours(paint, w = 128) {
  const h = 1024, data = new Uint8Array(w * h * 4);
  let sum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h, { across, turn } = winding(u, v), i = (y * w + x) * 4;
    const gap = 0.34 + 0.66 * Math.sqrt(Math.max(0, 1 - across * across));
    const rgb = paint(u, v, across, turn);
    for (let k = 0; k < 3; k++) data[i + k] = toByte(rgb[k] * gap);
    data[i + 3] = 255;
    sum += gap;
  }
  const texture = dataTexture(data, w, h, true);
  texture.userData.mean = sum / (w * h); // how much the gaps darken it from far away
  return texture;
}

/* ---------- glitter ---------- */

export function flakes(share = 0.16, seed = 3) {
  const n = 256, random = rng(seed), normal = new Uint8Array(n * n * 4), rough = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const on = random() < share, a = random() * Math.PI * 2, t = on ? 0.2 + random() * 0.55 : 0;
    normal.set([127.5 + 127.5 * Math.cos(a) * t, 127.5 + 127.5 * Math.sin(a) * t, 127.5 + 127.5 * Math.sqrt(1 - t * t), 255], i * 4);
    rough.set([255, on ? 60 : 150, on ? 235 : 20, 255], i * 4); // green: roughness, blue: metalness
  }
  return { normal: dataTexture(normal, n, n, false), rough: dataTexture(rough, n, n, false) };
}

/* ---------- workshop materials ---------- */

const mix = (a, b, t) => a + (b - a) * t;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
function fill(ctx, w, h, colourAt) {
  const image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = colourAt(x / w, y / h, x, y), i = (y * w + x) * 4;
    image.data[i] = c[0]; image.data[i + 1] = c[1]; image.data[i + 2] = c[2]; image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

// Birch face: long soft figure along x, fine pores.
export function birch(light = '#EBD6B2', dark = '#CFAE7E', seed = 11) {
  const [a, b] = [rgb(light), rgb(dark)];
  const wide = noise(3, 9, seed), bend = noise(4, 5, seed + 1), fine = noise(16, 220, seed + 2), pores = noise(60, 512, seed + 3);
  return canvasTexture(1024, 512, (ctx, w, h) => fill(ctx, w, h, (u, v) => {
    const y = v + (bend(u * 4, v * 5) - 0.5) * 0.09;
    const rings = 0.5 + 0.5 * Math.sin((wide(u * 3, y * 9) * 5 + y * 26) * 2);
    let t = 0.16 + rings * 0.26 + (fine(u * 16, y * 220) - 0.5) * 0.34;
    if (pores(u * 60, v * 512) > 0.9) t += 0.16;
    return a.map((c, k) => mix(c, b[k], clamp(t)));
  }), { repeat: true });
}

// The edge of a birch board: thin layers, every other one with the grain end on.
export function plyEdge(layers = 7) {
  const grain = noise(200, 40, 21), long = noise(40, 90, 22);
  return canvasTexture(1024, 64, (ctx, w, h) => fill(ctx, w, h, (u, v) => {
    const n = Math.floor(v * layers), inside = v * layers - n;
    const base = n % 2 ? [176, 136, 92] : [232, 208, 168];
    const spots = n % 2 ? (grain(u * 200, v * 40) - 0.5) * 60 : (long(u * 40, v * 90) - 0.5) * 34;
    const line = inside < 0.12 ? -34 : 0;
    return base.map(c => clamp(c + spots + line, 0, 255));
  }), { repeat: true });
}

export function kraft(tone = '#C6A477') {
  const c = rgb(tone), soft = noise(8, 8, 31), grain = noise(128, 128, 32), random = rng(33);
  return canvasTexture(256, 256, (ctx, w, h) => {
    fill(ctx, w, h, (u, v) => {
      const t = (soft(u * 8, v * 8) - 0.5) * 7 + (grain(u * 128, v * 128) - 0.5) * 16;
      return c.map(k => clamp(k + t, 0, 255));
    });
    for (let i = 0; i < 260; i++) { // short fibres
      ctx.strokeStyle = random() < 0.5 ? 'rgba(90,62,34,.22)' : 'rgba(255,238,208,.24)';
      const x = random() * w, y = random() * h, a = random() * 7;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6); ctx.stroke();
    }
  }, { repeat: true });
}

// A fine bumpy surface, for the wall and for matte plastic.
export function grainNormals(size = 256, cells = 64, depth = 0.5, seed = 41) {
  const a = noise(cells, cells, seed), b = noise(cells * 2, cells * 2, seed + 1), data = new Uint8Array(size * size * 4);
  const at = (x, y) => a(x / size * cells, y / size * cells) + 0.5 * b(x / size * cells * 2, y / size * cells * 2);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * depth, (at(x, y - 1) - at(x, y + 1)) * depth, 1).normalize();
    data.set([127.5 + 127.5 * n.x, 127.5 + 127.5 * n.y, 127.5 + 127.5 * n.z, 255], (y * size + x) * 4);
  }
  return dataTexture(data, size, size, false);
}
