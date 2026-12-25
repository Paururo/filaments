// Small tools to build the models: rounded boxes, bevelled plates, tubes, and a kit
// that joins all the parts of one material into a single mesh.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const cache = new Map();
export const keep = (key, make) => cache.get(key) ?? cache.set(key, make()).get(key);
export const paint = (color, roughness = 0.6, more = {}) => keep(`paint ${color} ${roughness} ${JSON.stringify(more)}`,
  () => new THREE.MeshPhysicalMaterial({ color, roughness, ...more }));
export const metal = (color = '#B9BFC1', roughness = 0.34) => paint(color, roughness, { metalness: 0.9 });

// A box with soft edges, with the texture laid flat on each side at a fixed scale.
export function block(w, h, d, radius = 0.03, scale = 0.2, segments = 2) {
  const g = new RoundedBoxGeometry(w, h, d, segments, Math.min(radius, w / 2.01, h / 2.01, d / 2.01));
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    if (y >= x && y >= z) uv.setXY(i, p.getX(i) * scale, p.getZ(i) * scale);
    else if (x >= z) uv.setXY(i, p.getZ(i) * scale, p.getY(i) * scale);
    else uv.setXY(i, p.getX(i) * scale, p.getY(i) * scale);
  }
  return g;
}

export const rod = (r, length, axis = 'y', segments = 24, r2 = r) => {
  const g = new THREE.CylinderGeometry(r2, r, length, segments);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
};

// A turned part: pairs of radius and height.
export const turned = (points, segments = 48) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), segments);

export function roundedShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// The same outline as a hole.
export function roundedHole(w, h, r, x = 0, y = 0) {
  const p = new THREE.Path(roundedShape(w, h, r).getPoints(8).reverse().map(v => v.clone().add(new THREE.Vector2(x, y))));
  return p;
}

// A flat plate with bevelled edges, centred in depth.
export function plate(shape, depth, bevel = 0.012, curveSegments = 16) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.0001, depth - bevel * 2), bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments, steps: 1 });
  g.translate(0, 0, -depth / 2 + bevel);
  return g;
}

export const tube = (points, r, segments = 40, round = 10, closed = false) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed), segments, r, round, closed);

const usable = geometry => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
  return g;
};
export const join = list => mergeGeometries(list.map(usable));

export class Kit {
  constructor() { this.lists = new Map(); }

  add(geometry, material, x = 0, y = 0, z = 0, turn = [0, 0, 0], scale = 1) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), Array.isArray(scale) ? new THREE.Vector3(...scale) : new THREE.Vector3(scale, scale, scale));
    if (!this.lists.has(material)) this.lists.set(material, []);
    this.lists.get(material).push(usable(geometry).clone().applyMatrix4(m));
    return this;
  }

  build(parent = new THREE.Group()) {
    for (const [material, list] of this.lists) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material);
      mesh.castShadow = !material.transparent;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    return parent;
  }
}

export function solid(geometry, material, x = 0, y = 0, z = 0, parent = null) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = !material.transparent;
  m.receiveShadow = true;
  parent?.add(m);
  return m;
}
