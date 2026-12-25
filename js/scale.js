// A kitchen scale with a small display. The spool is laid on it to weigh it.
import * as THREE from 'three';
import { block, Kit, metal, paint, plate, roundedShape, turned } from './parts.js';

const SEGMENTS = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abfgcd', '-': 'g', ' ': '' };

export class Scale {
  constructor() {
    this.group = new THREE.Group();
    const k = new Kit(), body = paint('#D9DCDA', 0.42, { clearcoat: 0.4, clearcoatRoughness: 0.3 }), dark = paint('#1B1E20', 0.4);
    k.add(plate(roundedShape(2.3, 2.75, 0.24), 0.24, 0.05), body, 0, 0.18, 0.2, [-Math.PI / 2, 0, 0]);
    k.add(plate(roundedShape(2.16, 2.6, 0.2), 0.05, 0.015), dark, 0, 0.055, 0.2, [-Math.PI / 2, 0, 0]);
    for (const x of [-1, 1]) for (const z of [-0.95, 1.35]) k.add(turned([[0, 0], [0.12, 0], [0.13, 0.04], [0, 0.04]], 24), dark, x * 0.86, 0, z);
    k.add(plate(roundedShape(2.0, 2.0, 0.2), 0.05, 0.016), metal('#C9CDCE', 0.4), 0, 0.355, 0.0, [-Math.PI / 2, 0, 0]);
    k.add(turned([[0, 0], [0.5, 0], [0.5, 0.04], [0, 0.04]], 40), dark, 0, 0.3, 0);
    for (const x of [-0.82, 0.82]) k.add(turned([[0, 0], [0.13, 0], [0.13, 0.02], [0.11, 0.032], [0, 0.032]], 32), paint('#B9BEBD', 0.5), x, 0.3, 1.32);
    k.add(block(1.16, 0.02, 0.36, 0.008), dark, 0, 0.302, 1.32);
    k.build(this.group);
    this.canvas = document.createElement('canvas');
    this.canvas.width = 420; this.canvas.height = 128;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.3), new THREE.MeshStandardMaterial({ color: '#000000', roughness: 0.2, emissive: '#FFFFFF', emissiveMap: this.texture, emissiveIntensity: 0.85 }));
    face.rotation.x = -Math.PI / 2;
    face.position.set(0, 0.3135, 1.32);
    this.group.add(face);
    this.show(0);
  }

  // Shows a number of grams, with digits made of seven bars.
  show(grams) {
    const ctx = this.canvas.getContext('2d'), text = String(Math.min(99999, Math.round(grams))).padStart(5, ' ');
    if (text === this.text) return false;
    this.text = text;
    ctx.fillStyle = '#A9BDA4'; ctx.fillRect(0, 0, 420, 128);
    const bars = { a: [8, 0, 34, 8], b: [42, 6, 8, 40], c: [42, 52, 8, 40], d: [8, 90, 34, 8], e: [0, 52, 8, 40], f: [0, 6, 8, 40], g: [8, 45, 34, 8] };
    [...text].forEach((digit, i) => {
      for (const [name, [x, y, w, h]] of Object.entries(bars)) {
        ctx.fillStyle = SEGMENTS[digit].includes(name) ? '#17201D' : 'rgba(23,32,29,.07)';
        ctx.beginPath(); ctx.roundRect(24 + i * 66 + x, 15 + y, w, h, 3); ctx.fill();
      }
    });
    ctx.fillStyle = '#17201D';
    ctx.font = '700 44px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('g', 366, 108);
    this.texture.needsUpdate = true;
    return true;
  }
}
