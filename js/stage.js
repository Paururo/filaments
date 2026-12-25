// Draws the scene. Two layers are put together: the room, and in front of it the
// object that is being looked at. While something moves, each frame is drawn once.
// When all is still, many frames with the lights moved a little are averaged, which
// gives soft shadows and smooth edges. Then drawing stops until something changes.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const ease = {
  inOut: t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  out: t => 1 - (1 - t) ** 3,
  back: t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
  linear: t => t,
};

const UP = new THREE.Vector3(0, 1, 0);
const halton = (i, base) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); } return r; };

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (uniforms, fragmentShader, extra = {}) => new THREE.ShaderMaterial({
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
  vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `varying vec2 at;\n${fragmentShader}`, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
});

class Layer {
  constructor(stage, { samples, keyMap, skyMap, spread = 0.05 }) {
    this.stage = stage;
    this.samples = samples;
    this.spread = spread;
    this.scene = new THREE.Scene();
    this.scene.environment = stage.environment;
    this.key = new THREE.DirectionalLight('#FFF3E0', 1);
    this.sky = new THREE.DirectionalLight('#EAF1FF', 1);
    this.lamp = new THREE.DirectionalLight('#FFE8CB', 0); // the strips under the shelves, at night
    this.keyFrom = new THREE.Vector3(-0.52, 0.78, 0.66).normalize();
    this.skyFrom = new THREE.Vector3(0.32, 0.72, 0.62).normalize();
    this.key.shadow.mapSize.setScalar(keyMap);
    this.sky.shadow.mapSize.setScalar(skyMap);
    for (const light of [this.key, this.sky]) {
      light.castShadow = true;
      light.shadow.normalBias = 0.025;
      light.shadow.bias = -0.0004;
      light.shadow.radius = 3;
    }
    this.lamp.position.set(0, 1, 0.9);
    this.scene.add(this.key, this.key.target, this.sky, this.sky.target, this.lamp);
    this.centre = new THREE.Vector3();
    this.reach = 10;
    this.count = 0;
    this.blend = 0;
    this.dirty = true;
    this.quietSince = 0;
    this.empty = true;
  }

  // The part of the scene that needs shadows. `turn` turns the lights with the camera.
  aim(centre, reach, turn = 0) {
    this.keyFrom.set(-0.52, 0.78, 0.66).normalize().applyAxisAngle(UP, turn);
    this.skyFrom.set(0.32, 0.72, 0.62).normalize().applyAxisAngle(UP, turn);
    this.turn = turn;
    this.centre.copy(centre);
    this.reach = reach;
    for (const light of [this.key, this.sky]) {
      const c = light.shadow.camera;
      c.left = c.bottom = -reach; c.right = c.top = reach;
      c.near = 0.5; c.far = reach * 4;
      c.updateProjectionMatrix();
      light.target.position.copy(centre);
      light.target.updateMatrixWorld();
    }
    this.rest();
  }

  place(light, from) { light.position.copy(this.centre).addScaledVector(from, this.reach * 2); }

  rest() {
    this.place(this.key, this.keyFrom);
    this.place(this.sky, this.skyFrom);
    this.key.shadow.radius = 4;
    this.sky.shadow.radius = 7;
    this.sky.shadow.intensity = 0.55;
  }

  // The pictures are made when the layer is first drawn, and freed when it is empty.
  ready() {
    const { x: w, y: h } = this.stage.size, key = `${w} ${h}`;
    if (this.sized === key) return;
    this.free();
    this.sized = key;
    const make = (samples, depthBuffer) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer });
    this.live = make(this.stage.ratio > 1.5 ? 2 : 4, true);
    this.sample = make(0, true);
    this.sum = make(0, false);
    this.mixed = make(0, false);
  }

  free() {
    for (const target of [this.live, this.sample, this.sum, this.mixed]) target?.dispose();
    this.live = this.sample = this.sum = this.mixed = this.sized = null;
    this.count = this.blend = 0;
  }

  // Draws what is in the layer in a very small picture, only to have its materials ready.
  // The live one has several samples for each point and the still ones have one, so there are two.
  warm(camera, i) {
    this.tiny ??= [this.stage.ratio > 1.5 ? 2 : 4, 0].map(samples => new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples }));
    this.stage.renderer.shadowMap.needsUpdate = true;
    this.draw(this.tiny[i], camera);
    this.stage.renderer.setRenderTarget(null);
  }

  draw(target, camera = this.stage.camera) {
    const { renderer } = this.stage;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.scene, camera);
  }

  drawLive() {
    this.ready();
    this.stage.renderer.shadowMap.needsUpdate = true;
    this.draw(this.live);
    this.count = 0;
    this.blend = 0;
    this.dirty = false;
  }

  // One more frame of the average, with the lights and the camera moved a little.
  refine() {
    const { camera, renderer, size } = this.stage, i = this.count + 1;
    const a = halton(i, 2) * Math.PI * 2, r = Math.sqrt(halton(i, 3)) * this.spread;
    const from = new THREE.Vector3(), side = new THREE.Vector3(1, 0, 0).cross(this.keyFrom).normalize(), up = new THREE.Vector3().crossVectors(this.keyFrom, side);
    from.copy(this.keyFrom).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
    this.place(this.key, from);
    // the sky: any direction from above and from the front
    const b = halton(i, 5) * Math.PI * 2, q = Math.sqrt(halton(i, 7)) * 0.98, z = Math.sqrt(1 - q * q);
    from.set(Math.cos(b) * q, Math.sin(b) * q, z).applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.72);
    if (from.z < 0.04) from.z = 0.04 - from.z;
    this.place(this.sky, from.normalize().applyAxisAngle(UP, this.turn ?? 0));
    this.key.shadow.radius = this.sky.shadow.radius = 1.5;
    this.sky.shadow.intensity = 1;
    const jx = halton(i, 2) - 0.5, jy = halton(i, 3) - 0.5, m = camera.projectionMatrix.elements;
    m[8] += jx * 2 / size.x; m[9] += jy * 2 / size.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    renderer.shadowMap.needsUpdate = true;
    this.draw(this.sample);
    camera.updateProjectionMatrix();
    this.rest();
    this.stage.blit(this.stage.adder, this.sum, { image: this.sample.texture, part: 1 / i });
    this.count = i;
    this.blend = THREE.MathUtils.smoothstep(i / this.samples, 0.12, 1);
  }
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.autoClear = false;
    r.toneMapping = THREE.NeutralToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.localClippingEnabled = true;
    this.small = matchMedia('(pointer: coarse)').matches;
    const pmrem = new THREE.PMREMGenerator(r);
    this.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    pmrem.dispose();
    this.camera = new THREE.PerspectiveCamera(24, 1, 1, 220);
    this.size = new THREE.Vector2(1, 1);
    this.quality = 1;
    this.room = new Layer(this, { samples: this.small ? 28 : 48, keyMap: this.small ? 2048 : 3072, skyMap: this.small ? 1024 : 2048 });
    this.front = new Layer(this, { samples: this.small ? 24 : 40, keyMap: 1024, skyMap: 1024, spread: 0.09 });
    this.room.empty = false;
    this.focus = 0;    // 0: the room is sharp, 1: it is blurred behind the front layer
    this.shade = 0.3;  // how much darker the room gets behind it
    this.shift = new THREE.Vector2(); // moves the picture, in pixels, to leave room for a panel
    this.tweens = new Set();
    this.actors = new Set(); // called on every frame; they return true while they move something

    this.adder = pass({ image: null, part: 1 }, 'uniform sampler2D image; uniform float part; void main() { gl_FragColor = texture2D(image, at) * part; }', {
      transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, premultipliedAlpha: true,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusConstantAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusConstantAlphaFactor,
    });
    this.blur = pass({ image: null, step: new THREE.Vector2() }, `uniform sampler2D image; uniform vec2 step;
      void main() { vec4 c = vec4(0.); float n = 0.; for (int i = -7; i <= 7; i++) { float w = exp(-float(i * i) / 18.); c += texture2D(image, at + step * float(i)) * w; n += w; } gl_FragColor = c / n; }`);
    this.mixer = pass({ live: null, settled: null, amount: 0 }, 'uniform sampler2D live, settled; uniform float amount; void main() { gl_FragColor = mix(texture2D(live, at), texture2D(settled, at), amount); }');
    this.finish = pass({ room: null, soft: null, front: null, focus: 0, dim: 1, hasFront: 0 }, `
      uniform sampler2D room, soft, front; uniform float focus, dim, hasFront;
      float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 c = mix(texture2D(room, at).rgb, texture2D(soft, at).rgb, focus) * dim;
        vec4 f = texture2D(front, at) * hasFront;
        gl_FragColor = vec4(f.rgb + c * (1. - f.a), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (grain(gl_FragCoord.xy) - .5) / 255.;
      }`, { toneMapped: true });

    this.now = { target: new THREE.Vector3(0, 4, 0), distance: 30, azimuth: 0, polar: 1.45 };
    this.goal = { target: this.now.target.clone(), distance: 30, azimuth: 0, polar: 1.45 };
    this.home = null;            // the view of the whole shelf
    this.low = null;             // in a tall window, the view of what is under the shelf
    this.lean = new THREE.Vector2(); this.leanTo = new THREE.Vector2(); // the camera leans a little towards the pointer
    this.bounds = new THREE.Box3(new THREE.Vector3(-10, 0, -2), new THREE.Vector3(10, 10, 2));
    this.glide = 70;             // how slowly the camera follows, in ms
    this.grip = null;            // when set, the pointer moves something else and not the camera
    this.onTap = this.onPoint = () => {};
    this.listen();
    canvas.addEventListener('webglcontextlost', event => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.resize());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.changed(); });
    this.tick = this.tick.bind(this);
  }

  /* ---------- size and camera ---------- */

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    const most = this.small ? 1.9e6 : 3.6e6;
    this.ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(most / (w * h))) * this.quality;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.renderer.getDrawingBufferSize(this.size);
    this.css = { w, h };
    this.camera.aspect = w / h;
    this.applyShift();
    const [sw, sh] = [Math.ceil(this.size.x / 4), Math.ceil(this.size.y / 4)];
    this.soft?.forEach(t => t.dispose());
    this.soft = [0, 1].map(() => new THREE.WebGLRenderTarget(sw, sh, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.softReady = false;
    this.room.drawnHidden = false;
    this.changed();
  }

  applyShift() {
    const { w, h } = this.css;
    this.camera.setViewOffset(w, h, this.shift.x, this.shift.y, w, h);
  }

  /* ---------- moving the camera ---------- */

  get view() { return { ...this.now, target: this.now.target.clone(), shift: this.shift.clone() }; }

  set view({ target, distance, azimuth, polar, shift }) {
    for (const v of [this.now, this.goal]) { v.target.copy(target); v.distance = distance; v.azimuth = azimuth; v.polar = polar; }
    if (shift) { this.shift.copy(shift); this.applyShift(); }
    this.placeCamera();
  }

  placeCamera() {
    const { target, distance, azimuth, polar } = this.now;
    this.camera.position.setFromSphericalCoords(distance, polar + this.lean.y, azimuth + this.lean.x).add(target);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
  }

  // How far the camera stands to see everything that there is at a height.
  reach(y = this.goal.target.y) {
    const { home, low } = this, { clamp, lerp, smoothstep } = THREE.MathUtils;
    if (!home) return 90;
    return low ? lerp(home.distance, low.distance, smoothstep(clamp((home.target.y - y) / (home.target.y - low.target.y), 0, 1), 0, 1)) : home.distance;
  }

  limit() {
    const g = this.goal, { clamp, lerp, smoothstep } = THREE.MathUtils, { home, low, bounds } = this;
    g.distance = clamp(g.distance, 3.4, this.reach() * (low ? 1 : 1.15));
    g.azimuth = clamp(g.azimuth, -0.95, 0.95);
    g.polar = clamp(g.polar, 0.98, 1.6);
    bounds.clampPoint(g.target, g.target);
    if (low) { // from far away the ends are the two views; from close by, the ends of the furniture
      const far = smoothstep(g.distance / this.reach(), 0.35, 1);
      g.target.y = clamp(g.target.y, lerp(bounds.min.y, low.target.y, far), lerp(bounds.max.y, home.target.y, far));
    }
  }

  // How much a drag moves the camera sideways and how much it turns it: from far away
  // it turns, from close by it slides along the shelf.
  get close() { return this.home ? THREE.MathUtils.smoothstep(1 - this.goal.distance / this.reach(), 0.06, 0.4) : 0; }

  drag(dx, dy, slide = this.close) {
    const g = this.goal, { low } = this, unit = 2 * g.distance * Math.tan(this.camera.fov * Math.PI / 360) / this.css.h, part = g.distance / this.reach();
    g.azimuth -= dx * 0.0032 * (1 - slide * 0.85);
    if (!low) g.polar -= dy * 0.0026 * (1 - slide * 0.85); // a tall shelf is looked at from top to bottom instead
    g.target.x -= dx * unit * slide * Math.cos(g.azimuth);
    g.target.y += dy * unit * (low ? 1 : slide);
    this.limit();
    if (low) { g.distance = part * this.reach(); this.limit(); }
    this.wake();
  }

  zoom(factor, x, y) {
    const g = this.goal, before = g.distance;
    g.distance *= factor;
    this.limit();
    const change = 1 - g.distance / before, rect = this.canvas.getBoundingClientRect();
    const unit = 2 * before * Math.tan(this.camera.fov * Math.PI / 360) / this.css.h; // keeps what is under the pointer in its place
    g.target.x += (x - rect.left - rect.width / 2 + this.shift.x) * unit * change;
    g.target.y -= (y - rect.top - rect.height / 2 + this.shift.y) * unit * change;
    if (factor > 1 && this.home) { // going back ends where it started, with everything in the middle
      const back = THREE.MathUtils.clamp((g.distance - before) / Math.max(1e-3, this.reach() - before), 0, 1), { target } = this.home;
      g.target.x += (target.x - g.target.x) * back;
      if (!this.low) { g.target.y += (target.y - g.target.y) * back; g.target.z += (target.z - g.target.z) * back; }
    }
    this.limit();
    this.wake();
  }

  listen() {
    const { canvas } = this, fingers = new Map();
    let moved = 0, started = 0, pinch = null, many = false, speed = 0, last = 0;
    const between = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, long: Math.hypot(a.x - b.x, a.y - b.y) }; };
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('pointerdown', event => {
      canvas.setPointerCapture(event.pointerId);
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.size === 1) { moved = 0; started = event.timeStamp; many = false; speed = 0; this.glide = 70; this.grip?.start?.(); }
      if (fingers.size === 2) { pinch = between(); many = true; }
      this.pressed = true;
      this.wake();
    });
    canvas.addEventListener('pointermove', event => {
      const old = fingers.get(event.pointerId);
      if (!old) {
        if (event.pointerType !== 'mouse') return;
        const rect = canvas.getBoundingClientRect();
        if (!calm.matches) this.leanTo.set(((event.clientX - rect.left) / rect.width - 0.5) * 0.07, ((event.clientY - rect.top) / rect.height - 0.5) * -0.03);
        this.onPoint(event.clientX, event.clientY);
        this.wake();
        return;
      }
      const dx = event.clientX - old.x, dy = event.clientY - old.y;
      old.x = event.clientX; old.y = event.clientY;
      moved += Math.hypot(dx, dy);
      speed = THREE.MathUtils.lerp(speed, dy / Math.max(4, event.timeStamp - last), 0.5);
      last = event.timeStamp;
      if (moved < 5 && fingers.size === 1) return; // a tap may tremble
      if (fingers.size === 2) {
        const p = between();
        if (this.grip) this.grip.zoom?.(p.long / pinch.long);
        else { this.zoom(pinch.long / p.long, p.x, p.y); this.drag(p.x - pinch.x, p.y - pinch.y, 1); }
        pinch = p;
      } else if (this.grip) this.grip.move(dx, dy, event.timeStamp);
      else this.drag(dx, dy, event.buttons === 2 || event.shiftKey ? 1 : undefined);
    });
    const end = event => {
      if (!fingers.delete(event.pointerId)) return;
      if (fingers.size) return;
      this.pressed = false;
      if (event.type === 'pointerup' && moved < 5 && !many && event.button === 0 && event.timeStamp - started < 600) this.onTap(event.clientX, event.clientY, event.pointerType);
      else if (this.grip) this.grip.end?.();
      else if (this.low && !many && event.timeStamp - last < 80 && Math.abs(speed) > 0.15) { this.glide = 240; this.drag(0, speed * 300); } // it glides on
      this.wake();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse' && !fingers.size) { this.leanTo.set(0, 0); this.onPoint(null); this.wake(); } });
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      const amount = Math.exp(THREE.MathUtils.clamp(event.deltaY * (event.ctrlKey ? 0.01 : event.deltaMode ? 0.05 : 0.0016), -0.4, 0.4));
      if (this.grip) this.grip.zoom?.(1 / amount); else this.zoom(amount, event.clientX, event.clientY);
    }, { passive: false });
  }

  // Brings the camera a little nearer to where it should be. Returns whether it moved.
  follow(dt) {
    const k = 1 - Math.exp(-dt / this.glide), slow = 1 - Math.exp(-dt / 220), { now: a, goal: b } = this;
    const gap = a.target.distanceTo(b.target) / a.distance + Math.abs(a.distance / b.distance - 1) + Math.abs(a.azimuth - b.azimuth) + Math.abs(a.polar - b.polar);
    const tilt = this.lean.distanceTo(this.leanTo);
    if (gap < 1e-5 && tilt < 2e-5) return false;
    if (gap < 4e-4) this.settle(); else {
      a.target.lerp(b.target, k); a.distance += (b.distance - a.distance) * k;
      a.azimuth += (b.azimuth - a.azimuth) * k; a.polar += (b.polar - a.polar) * k;
    }
    if (tilt < 3e-4) this.lean.copy(this.leanTo); else this.lean.lerp(this.leanTo, slow);
    this.placeCamera();
    return true;
  }

  settle() { const { now: a, goal: b } = this; a.target.copy(b.target); a.distance = b.distance; a.azimuth = b.azimuth; a.polar = b.polar; }

  // The view that shows the whole of a box inside the free part of the window.
  // `free` is that part, in pixels: { left, right, top, bottom } margins.
  fit(box, { azimuth = 0, polar = 1.45, free = {}, target = box.getCenter(new THREE.Vector3()) } = {}) {
    const { w, h } = this.css, { left = 0, right = 0, top = 0, bottom = 0 } = free;
    const probe = new THREE.PerspectiveCamera(this.camera.fov, w / h, 0.1, 1000);
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    const [fx, fy] = [Math.max(80, w - left - right) / w, Math.max(80, h - top - bottom) / h];
    const p = new THREE.Vector3(), aim = target.clone();
    let low = 2, high = 160;
    const spread = distance => {
      probe.position.setFromSphericalCoords(distance, polar, azimuth).add(aim);
      probe.lookAt(aim); probe.updateMatrixWorld();
      const e = { x0: 9, x1: -9, y0: 9, y1: -9 };
      for (const c of corners) { p.copy(c).project(probe); if (p.z > 1) return null; e.x0 = Math.min(e.x0, p.x); e.x1 = Math.max(e.x1, p.x); e.y0 = Math.min(e.y0, p.y); e.y1 = Math.max(e.y1, p.y); }
      return e;
    };
    for (let i = 0; i < 26; i++) {
      const middle = (low + high) / 2, e = spread(middle);
      if (e && (e.x1 - e.x0) / 2 <= fx && (e.y1 - e.y0) / 2 <= fy) high = middle; else low = middle;
    }
    const e = spread(high); // centre what is seen, as the box is not symmetric in perspective
    const shift = new THREE.Vector2(
      (right - left) / 2 + (e.x0 + e.x1) / 2 * w / 2,
      (bottom - top) / 2 - (e.y0 + e.y1) / 2 * h / 2);
    return { target: aim, distance: high, azimuth, polar, shift };
  }

  fly(to, ms = 900) {
    const from = this.view, mix = THREE.MathUtils.lerp;
    return this.tween(ms, t => {
      this.view = {
        target: from.target.clone().lerp(to.target, t), distance: mix(from.distance, to.distance, t),
        azimuth: mix(from.azimuth, to.azimuth, t), polar: mix(from.polar, to.polar, t),
        shift: from.shift.clone().lerp(to.shift ?? from.shift, t),
      };
    }, { key: 'camera' });
  }

  /* ---------- time ---------- */

  // Calls `update` with a value from 0 to 1. A new tween with the same key replaces the old one.
  tween(ms, update, { delay = 0, easing = ease.inOut, key = null } = {}) {
    if (key) for (const t of this.tweens) if (t.key === key) { this.tweens.delete(t); t.done(false); }
    return new Promise(done => {
      if (calm.matches || ms <= 0) { update(1); this.changed(); return done(true); }
      this.tweens.add({ start: null, ms, delay, update, easing, key, done });
      this.wake();
    });
  }

  changed() { this.room.dirty = true; if (!this.front.empty) this.front.dirty = true; this.wake(); }
  touched() { this.front.dirty = true; this.wake(); } // only the front layer changed

  // Turns the front layer on or off.
  setFront(on) {
    this.front.empty = !on;
    if (!on) this.front.free();
    this.changed();
  }
  wake() { if (!this.running) { this.running = true; this.last = 0; requestAnimationFrame(this.tick); } }

  tick(now) {
    const dt = this.last ? Math.min(50, now - this.last) : 16;
    this.last = now;
    let moving = false;
    for (const t of this.tweens) {
      t.start ??= now + t.delay;
      const part = (now - t.start) / t.ms;
      if (part < 0) { moving = true; continue; }
      t.update(t.easing(Math.min(1, part)));
      moving = true;
      if (part >= 1) { this.tweens.delete(t); t.done(true); }
    }
    let front = false;
    for (const actor of this.actors) { const did = actor(dt, now); if (did === 'front') front = true; else if (did) moving = true; }
    if (this.follow(dt)) moving = true;
    if (moving) { this.room.dirty = true; if (!this.front.empty) this.front.dirty = true; }
    if (front) this.front.dirty = true;
    this.watch(dt, moving || front);
    this.frame(now);
    const pending = [this.room, this.front].some(l => !l.empty && (l.dirty || (l.count < l.samples && !(l === this.room && this.focus > 0.98))));
    if (moving || front || pending || this.tweens.size) requestAnimationFrame(this.tick); else this.running = false;
  }

  // On a slow computer the picture gets a little coarser, so that it moves well.
  watch(dt, busy) {
    if (!busy || dt >= 50) { this.slow = 0; return; }
    this.slow = dt > 27 ? (this.slow ?? 0) + 1 : Math.max(0, (this.slow ?? 0) - 1);
    if (this.slow > 24 && this.quality > 0.55) { this.quality *= 0.8; this.slow = 0; this.resize(); }
  }

  frame(now) {
    if (!this.css) return;
    let news = false;
    for (const layer of [this.room, this.front]) {
      if (layer.empty) continue;
      const hidden = layer === this.room && this.focus > 0.98; // blurred: one plain frame is enough
      if (layer.dirty) {
        if (!(hidden && layer.drawnHidden)) { layer.drawLive(); layer.fresh = true; }
        layer.drawnHidden = hidden;
        layer.dirty = false;
        layer.quietSince = now;
        news = true;
      } else if (!hidden && layer.count < layer.samples && now - layer.quietSince > 140) {
        layer.refine();
        layer.fresh = true;
        news = true;
      }
    }
    if (news) this.present();
  }

  blit(material, target, values = {}) {
    for (const [k, v] of Object.entries(values)) if (material.uniforms[k]) material.uniforms[k].value = v;
    if (material === this.adder) this.adder.blendAlpha = values.part;
    quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(quad, flat);
  }

  // The newest picture of a layer: the plain frame, going over to the average.
  pictureOf(layer) {
    if (layer.blend <= 0) return layer.live.texture;
    if (layer.blend >= 1) return layer.sum.texture;
    this.blit(this.mixer, layer.mixed, { live: layer.live.texture, settled: layer.sum.texture, amount: layer.blend });
    return layer.mixed.texture;
  }

  present() {
    const room = this.pictureOf(this.room);
    if (this.focus > 0 && (this.room.fresh || this.softReady !== this.focus)) {
      const [a, b] = this.soft, k = 1.15 * this.focus;
      this.blit(this.blur, a, { image: room, step: new THREE.Vector2(k / a.width, 0) });
      this.blit(this.blur, b, { image: a.texture, step: new THREE.Vector2(0, k / a.height) });
      this.blit(this.blur, a, { image: b.texture, step: new THREE.Vector2(k * 1.7 / a.width, 0) });
      this.blit(this.blur, b, { image: a.texture, step: new THREE.Vector2(0, k * 1.7 / a.height) });
      this.softReady = this.focus;
    }
    if (this.focus === 0) this.softReady = false;
    this.room.fresh = false;
    this.blit(this.finish, null, {
      room, soft: this.soft[1].texture, front: this.front.empty ? null : this.pictureOf(this.front),
      focus: THREE.MathUtils.smoothstep(this.focus, 0, 0.35), dim: 1 - this.shade * this.focus, hasFront: this.front.empty ? 0 : 1,
    });
  }

  /* ---------- pointing ---------- */

  // Which of the objects is under a point of the page.
  ray(x, y) {
    const { left, top, width, height } = this.canvas.getBoundingClientRect();
    const caster = new THREE.Raycaster();
    caster.setFromCamera(new THREE.Vector2((x - left) / width * 2 - 1, 1 - (y - top) / height * 2), this.camera);
    return caster;
  }

  // Where a point of the room falls on the page, in pixels.
  toPage(point) {
    const p = point.clone().project(this.camera), { left, top, width, height } = this.canvas.getBoundingClientRect();
    return { x: left + (p.x + 1) / 2 * width, y: top + (1 - p.y) / 2 * height };
  }
}
