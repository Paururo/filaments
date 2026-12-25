// Everything that happens in the 3D scene. The page tells it which spools there are
// and what to do; it tells the page what was touched.
import * as THREE from 'three';
import { calm, ease, Stage } from './stage.js';
import { Workshop } from './workshop.js';
import { plasticMaterial, RADIUS, Sample, Spool3D } from './spool3d.js';
import { A1, X1C } from './printers.js';
import { partNames, pieceParts, toolPath } from './pieces.js';
import { hexes, lab, loads, palettes, SIZES } from './data.js';

const { lerp, smoothstep, clamp } = THREE.MathUtils;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Y = V3(0, 1, 0);
const turnY = angle => new THREE.Quaternion().setFromAxisAngle(Y, angle);
const euler = (x, y, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));

// Trying whether a spool fits: the slot of each AMS that is seen best, and a colour for each answer.
const TRIED = { X1C: 3, A1: 0 };
const VERDICT = { yes: '#2E9E5B', no: '#D2452B', maybe: '#E0A52E', '': '#C9CCC5' };

export class World {
  constructor(canvas, { bambu, onPick, onHover }) {
    Object.assign(this, { bambu, onPick, onHover });
    const stage = this.stage = new Stage(canvas);
    this.shop = new Workshop(stage);
    this.printers = { X1C: new X1C(), A1: new A1() };
    for (const p of Object.values(this.printers)) stage.room.scene.add(p.group);
    this.actors = new Map();  // one for each spool in sight, by id
    this.mode = 'shelf';
    this.insets = { left: 0, right: 0, top: 0, bottom: 0 };
    this.dusk = 0;
    this.held = null;         // the spool that is looked at
    this.job = null;          // what a printer is doing
    this.decor = new THREE.Group();
    stage.room.scene.add(this.decor);
    stage.actors.add((dt, now) => this.live(dt, now));
    stage.onTap = (x, y, kind) => this.tap(x, y, kind);
    stage.onPoint = (x, y) => this.point(x, y);
    this.pieceTurn = 0;
  }

  /* ---------- window and home view ---------- */

  // `insets` is what covers the window on each side; with a spool in front it may be more.
  resize(insets = this.insets, front = insets) {
    this.insets = insets;
    this.stage.resize();
    if (!this.list) return;
    if (this.furnish()) { this.arrange(this.list, { now: true }); if (this.mode === 'fit') this.tryFit(...this.tried, { now: true }); }
    this.setHome();
    this.found &&= this.closeUp();
    this.stage.view = this.view();
    if (this.held) this.held.insets = front;
    this.pose();
  }

  // The free part of the window changed, because a panel came or went.
  setInsets(insets, ms = 700) {
    const { stage, held } = this, owner = held ?? this, from = owner.insets, same = JSON.stringify(insets) === JSON.stringify(from);
    if (held || this.mode === 'map') { // the thing in front goes to the middle of the free part
      if (same) return;
      stage.tween(ms, t => {
        const now = Object.fromEntries(Object.keys(insets).map(k => [k, lerp(from[k], insets[k], t)]));
        if (held) held.insets = now; else this.insets = now;
        this.pose();
      }, { key: 'insets' });
      return;
    }
    this.insets = insets;
    if (!same || this.framed !== JSON.stringify(insets)) this.reframe(ms);
  }

  // Looks at the whole shelf, at what a search found, or at the printers if they are busy.
  view() { return this.mode === 'print' ? this.printView(this.job.printer) : this.mode === 'fit' ? this.fitView() : this.found ?? this.stage.home; }

  reframe(ms = 700) {
    this.setHome();
    if (this.found) this.found = this.closeUp();
    return this.stage.fly(this.view(), ms);
  }

  furnish() {
    const { w, h } = this.stage.css, { top, bottom } = this.insets;
    const changed = this.shop.build(this.total, w / Math.max(200, h - Math.min(top, 90) - Math.min(bottom, 110)));
    if (changed) {
      this.printers.X1C.group.position.copy(this.shop.places.x1c);
      this.printers.A1.group.position.copy(this.shop.places.a1);
      for (const p of Object.values(this.printers)) p.group.updateMatrixWorld(true);
    }
    return changed;
  }

  // The view of the whole shelf and, in a tall window, the one of the printers under it.
  setHome() {
    const { stage, insets: free } = this, { wide } = this.shop.layout, { w, h } = stage.css;
    this.framed = JSON.stringify(free);
    const home = stage.home = stage.fit(this.shop.box, { azimuth: wide ? -0.07 : 0, polar: 1.445, free });
    stage.low = null;
    if (wide) return;
    const half = 6.3, high = half * 2 * Math.max(0.6, (h - free.top - free.bottom) / (w - free.left - free.right));
    const low = stage.fit(new THREE.Box3(V3(-half, -0.8, -1.2), V3(half, high - 0.8, 2.2)), { polar: 1.445, free });
    low.target.y -= (low.shift.y - home.shift.y) * 2 * low.distance * Math.tan(stage.camera.fov * Math.PI / 360) / h;
    if (low.target.y < home.target.y - 0.5) stage.low = low;
  }

  /* ---------- putting the spools in their places ---------- */

  // `list` is what is shown, in order, and `total` is how many spools the furniture is for.
  setSpools(list, { total = list.length, filtered = false, first = false, all = list } = {}) {
    this.total = total;
    this.all = all; // also the ones that a search leaves out
    this.list = list;
    this.stage.resize();
    const rebuilt = this.furnish();
    this.setHome();
    if (first) this.stage.view = this.stage.home;
    this.arrange(list, { first });
    if (this.mode === 'map') { this.spreadMap(); this.poseMap(); }
    this.found = filtered && list.length && this.mode === 'shelf' ? this.closeUp() : null;
    if (!first && this.mode === 'shelf' && !this.held) this.stage.fly(this.found ?? this.stage.home, rebuilt ? 1100 : 850);
  }

  // The view of what a search found, if it is nearer than the one of the whole shelf.
  closeUp() {
    const slots = this.shop.slots(), box = new THREE.Box3(), least = 4.6;
    const spots = [...this.shelfOrder.map((_, i) => slots[Math.min(i, slots.length - 1)].position), ...[...this.seated.values()].map(s => s.position)];
    for (const p of spots) { box.expandByPoint(p.clone().add(V3(-1.2, -0.3, 0))); box.expandByPoint(p.clone().add(V3(1.2, 2.25, 0.9))); }
    const size = box.getSize(V3());
    if (size.y < least) box.expandByVector(V3(0, (least - size.y) / 2, 0));
    const { stage, insets: free } = this, view = stage.fit(box, { azimuth: -0.05, polar: 1.43, free });
    const unit = 2 * view.distance * Math.tan(stage.camera.fov * Math.PI / 360) / stage.css.h; // no more bare wall over the shelf than needed
    view.target.y -= Math.max(0, view.target.y + (stage.css.h - free.top - free.bottom) / 2 * unit - this.shop.box.max.y - 0.35);
    // under a hanging shelf the printers are out of sight, so what they hold has to be looked for
    return view.distance < this.stage.home.distance || (this.seated.size && !this.shop.layout.wide) ? view : null;
  }

  arrange(list, { now = false, first = false } = {}) {
    const { stage, shop } = this, slots = shop.slots(), seats = loads(list);
    this.seated = new Map();
    for (const [name, spools] of Object.entries(seats)) spools.forEach((spool, i) => {
      if (!spool) return;
      const seat = this.printers[name].seat(i);
      this.seated.set(spool.id, { position: seat.position.add(this.printers[name].group.position), angle: seat.angle, scale: 1, printer: name, slot: i });
    });
    const shelf = list.filter(s => !this.seated.has(s.id)), wanted = new Set(list.map(s => s.id));
    for (const [id, actor] of this.actors) {
      actor.parting = !wanted.has(id) && actor === this.held?.actor && !this.held.leaving; // it goes when it is let go
      if (!wanted.has(id) && !actor.parting) this.leave(actor, now);
    }
    let n = 0;
    list.forEach(spool => {
      const seat = this.seated.get(spool.id), i = seat ? -1 : n++;
      const home = seat ?? { position: slots[Math.min(i, slots.length - 1)].position.clone(), angle: slots[0].angle, scale: 1 };
      let actor = this.actors.get(spool.id);
      const fresh = !actor;
      if (fresh) {
        actor = { id: spool.id, obj: new Spool3D(spool, this.bambu), scale: 1 };
        actor.obj.setDusk(this.dusk);
        actor.obj.group.userData.actor = actor;
        this.actors.set(spool.id, actor);
        stage.room.scene.add(actor.obj.group);
        const start = home.position.clone().add(V3((Math.random() - 0.5) * 3, 3 + Math.random() * 2, 7 + Math.random() * 3));
        this.place(actor, { position: start, angle: home.angle + 1.4, scale: 0.6 });
      }
      actor.leaving = false;
      actor.obj.group.visible = true;
      const before = actor.home;
      actor.home = home;
      actor.order = i;
      if (actor === this.held?.actor || this.job?.using.includes(actor.id) || this.mode === 'map') return; // it goes there later
      const same = before && before.position.distanceTo(home.position) < 0.001 && Math.abs(before.angle - home.angle) < 0.001 && actor.obj.group.scale.x === 1;
      if (now) this.place(actor, home);
      else if (!same) this.move(actor, home, { ms: first ? 950 : 780, delay: first ? 60 + i * 22 : Math.min(500, Math.max(0, i) * 11), arc: fresh ? 0.4 : 1.5, lift: fresh ? 0.6 : 0 });
    });
    this.shelfOrder = shelf;
    if (first && !calm.matches) stage.tween(1, () => { shop.setTags(shelf); }, { delay: 500 }); else shop.setTags(shelf);
    this.showLoads(loads(this.all));
    this.decorate(list, slots, shelf.length, first ? 900 : 0);
    stage.changed();
  }

  // What the printers say about the spools they hold.
  showLoads(seats = this.lastSeats) {
    this.lastSeats = seats;
    for (const [name, spools] of Object.entries(seats)) {
      if (this.job?.printer === name) continue;
      const printer = this.printers[name], colours = spools.map(s => s && hexes(s)[0]), count = spools.filter(Boolean).length;
      printer.setLamps(colours);
      printer.say({ title: 'Ready', note: count ? `${count} of 4 slots in use` : 'No filament loaded', colours: colours.filter(Boolean) });
      if (name === 'A1') printer.rest();
    }
  }

  leave(actor, now) {
    if (actor.leaving) return;
    actor.leaving = true;
    const gone = () => { if (actor.leaving) { this.actors.delete(actor.id); actor.obj.dispose(); this.stage.changed(); } };
    if (now) return gone();
    const p = actor.obj.group.position, angle = actor.obj.group.rotation.y + 0.8;
    this.move(actor, { position: p.clone().add(V3(0, 0.6, 2.4)), angle, scale: 0.001 }, { ms: 420, arc: 0 }).then(gone);
  }

  // A few printed pieces in the empty end of the shelf.
  decorate(list, slots, used, delay) {
    const free = slots.length - used, count = Math.min(3, Math.floor((free - 1) / 2)), kinds = ['phage', 'cactus', 'helix'];
    const sets = palettes(list.filter(s => s.status !== 'empty'), 3, 1), key = `${count} ${slots.length} ${sets.map(s => s.spools.map(x => x.id + x.hex)).join()} ${this.shop.key}`;
    if (key === this.decorKey) return;
    this.decorKey = key;
    this.clearGroup(this.decor);
    if (!sets.length) return;
    for (let k = 0; k < count; k++) {
      const a = slots[slots.length - 1 - k * 2], b = slots[slots.length - 2 - k * 2];
      if (a.position.y !== b.position.y) break;
      const piece = this.makePiece(kinds[k], sets[k % sets.length].spools);
      piece.position.copy(a.position).lerp(b.position, 0.5).add(V3(0, 0, 0.1));
      piece.rotation.y = 0.5 - k * 0.7;
      this.decor.add(piece);
      if (delay) { piece.scale.setScalar(0.001); this.stage.tween(600, t => piece.scale.setScalar(0.86 * t), { delay: delay + k * 120, easing: ease.back }); } else piece.scale.setScalar(0.86);
    }
  }

  clearGroup(group) {
    for (const child of [...group.children]) { child.traverse(o => { if (o.isMesh) o.material.dispose(); }); child.removeFromParent(); }
  }

  place(actor, { position, angle, scale = 1 }) {
    const g = actor.obj.group;
    g.position.copy(position);
    g.quaternion.copy(turnY(angle));
    g.scale.setScalar(scale);
  }

  move(actor, to, { ms = 780, delay = 0, arc = 1.2, lift = 0, easing = ease.inOut } = {}) {
    const g = actor.obj.group, p = g.position.clone(), q = g.quaternion.clone(), s = g.scale.x, end = turnY(to.angle);
    const far = Math.min(1, p.distanceTo(to.position) / 3);
    const wheel = actor.obj.wheel, spin = wheel.rotation.x;
    return this.stage.tween(ms, t => {
      const bump = Math.sin(Math.PI * t);
      g.position.lerpVectors(p, to.position, t);
      g.position.z += bump * arc * far; g.position.y += bump * lift * far;
      g.quaternion.slerpQuaternions(q, end, t);
      g.scale.setScalar(lerp(s, to.scale ?? 1, t));
      wheel.rotation.x = lerp(spin, Math.round(spin / (Math.PI * 2)) * Math.PI * 2, t);
    }, { delay, easing, key: `move ${actor.id}` });
  }

  /* ---------- pointing and touching ---------- */

  under(x, y) {
    if (x === null) return null;
    const ray = this.stage.ray(x, y), front = this.mode === 'map' && !this.held;
    const list = [...this.actors.values()].filter(a => !a.leaving && a !== this.held?.actor);
    for (const a of list) a.obj.group.updateMatrixWorld();
    const hit = ray.intersectObjects(list.map(a => a.obj.proxy), false)[0];
    if (front) {
      const dot = this.map.dots && ray.intersectObject(this.map.dots, false)[0];
      if (dot && !(hit?.distance < dot.distance)) return { kind: 'dot', colour: this.map.colours[dot.instanceId] };
      return hit ? { kind: 'spool', id: hit.object.parent.userData.actor.id } : null;
    }
    let best = hit ? { kind: 'spool', id: hit.object.parent.userData.actor.id, far: hit.distance } : null;
    for (const [name, printer] of Object.entries(this.printers)) {
      const box = printer.frame.translate(printer.group.position), point = ray.ray.intersectBox(box, V3());
      if (!point) continue;
      const far = point.distanceTo(ray.ray.origin);
      if (best && (this.seated?.has(best.id) || best.far < far)) continue; // a spool inside a printer comes first
      best = { kind: 'printer', name, far };
    }
    return best;
  }

  point(x, y) {
    if (this.held || this.mode === 'print' || this.mode === 'fit') { this.hover(null); return; }
    this.pointing = x === null ? null : [x, y];
    if (this.waiting) return;
    this.waiting = requestAnimationFrame(() => {
      this.waiting = 0;
      this.hover(this.pointing ? this.under(...this.pointing) : null);
    });
  }

  hover(what) {
    const id = what?.kind === 'spool' ? what.id : null;
    if (id !== this.hovered) {
      const old = this.actors.get(this.hovered), now = this.actors.get(id);
      this.hovered = id;
      if (this.mode === 'shelf') { if (old && !old.leaving && old !== this.held?.actor) this.nudge(old, 0); if (now) this.nudge(now, 1); }
    }
    const actor = this.actors.get(id);
    this.onHover(what && { ...what, at: actor ? this.stage.toPage(actor.obj.group.position.clone().add(V3(0, RADIUS * 2 * actor.obj.group.scale.x, 0))) : null, page: this.pointing });
  }

  // The same, when something outside the scene points at a spool.
  nudgeOnly(id) {
    if (this.mode !== 'shelf' || id === this.hovered) return;
    const old = this.actors.get(this.hovered), now = this.actors.get(id);
    if (old && !old.leaving) this.nudge(old, 0);
    if (now && !now.leaving) this.nudge(now, 1);
    this.hovered = id;
  }

  // The spool under the pointer rolls forward a little.
  nudge(actor, on) {
    if (this.seated.has(actor.id) || this.stage.tweens.size > 12) return;
    const g = actor.obj.group, wheel = actor.obj.wheel, from = g.position.clone(), spin = wheel.rotation.x;
    const way = V3(0, 0, 1).applyQuaternion(turnY(actor.home.angle)), to = actor.home.position.clone().addScaledVector(way, on * 0.34);
    this.stage.tween(260, t => { g.position.lerpVectors(from, to, t); wheel.rotation.x = lerp(spin, on * 0.34, t); }, { key: `move ${actor.id}`, easing: ease.out });
  }

  tap(x, y) {
    if (this.held || this.mode === 'print' || this.mode === 'fit') return this.onPick(this.held ? { kind: 'outside', inside: this.touchesHeld(x, y) } : null);
    const what = this.under(x, y);
    this.onPick(what && { ...what, page: [x, y] });
  }

  touchesHeld(x, y) {
    const { obj } = this.held.actor;
    obj.group.updateMatrixWorld();
    return this.stage.ray(x, y).intersectObject(obj.proxy, false).length > 0;
  }

  /* ---------- something in front of the room ---------- */

  // A point in the middle of the free part of the window, so near that something of
  // `tall` units takes `fill` of it.
  spot(tall, fill, wide = tall) {
    const { stage } = this, { w, h } = stage.css, i = this.held?.insets ?? this.insets;
    const freeW = Math.max(120, w - i.left - i.right), freeH = Math.max(120, h - i.top - i.bottom);
    const size = Math.min(freeH * fill / tall, freeW * fill / wide); // pixels for each unit
    const deep = h / (2 * size * Math.tan(stage.camera.fov * Math.PI / 360));
    const at = V3(((i.left + freeW / 2) / w) * 2 - 1, 1 - ((i.top + freeH / 2) / h) * 2, 0.5).unproject(stage.camera).sub(stage.camera.position).normalize();
    const forward = stage.camera.getWorldDirection(V3());
    return stage.camera.position.clone().addScaledVector(at, deep / at.dot(forward));
  }

  focus(on, ms = 650) {
    const { stage } = this, from = stage.focus;
    if (on && stage.front.empty) stage.setFront(true);
    return stage.tween(ms, t => { stage.focus = lerp(from, on ? 1 : 0, t); }, { key: 'focus', easing: ease.out });
  }

  // Takes a spool from its place and holds it in front of the viewer.
  async hold(id, insets = this.insets) {
    const { stage } = this, actor = this.actors.get(id);
    if (!actor) return;
    if (this.held?.actor === actor && !this.held.leaving) { this.setInsets(insets); return; }
    this.hover(null);
    if (this.held) this.release({ keep: true });
    stage.settle();
    for (const key of [`move ${id}`]) for (const t of stage.tweens) if (t.key === key) stage.tweens.delete(t);
    const g = actor.obj.group;
    this.held = { actor, out: 0, yaw: 1.02, pitch: 0.16, spin: 0, tip: 0, zoom: 1, open: 0, insets,
      from: { position: g.position.clone(), quaternion: g.quaternion.clone(), scale: g.scale.x } };
    stage.front.scene.add(g);
    actor.obj.setDetail(true);
    this.lights();
    const held = this.held;
    stage.grip = {
      start: () => { held.spin = held.tip = 0; },
      move: (dx, dy, time) => {
        const dt = Math.max(8, time - (held.time ?? time - 16));
        held.time = time;
        held.yaw += dx * 0.009; held.pitch = clamp(held.pitch + dy * 0.007, -1.2, 1.35);
        held.spin = lerp(held.spin, dx * 0.009 / dt, 0.4); held.tip = 0;
        this.pose();
      },
      end: () => { if (performance.now() - held.time > 90) held.spin = 0; stage.wake(); },
      zoom: f => { held.zoom = clamp(held.zoom * f, 0.6, 2.6); this.pose(); },
    };
    this.focus(true);
    const hidden = this.map?.away ?? 0;
    await stage.tween(820, t => { held.out = t; held.twist = (t - 1) * 2.4; if (this.mode === 'map') this.map.away = lerp(hidden, 1, t); this.pose(); }, { key: `move ${id}` });
  }

  lights() {
    const { stage } = this, at = this.spot(2.2, 0.62);
    stage.front.scene.environmentIntensity = 0.34;
    stage.front.key.intensity = 2.4; stage.front.sky.intensity = 1.7;
    stage.front.aim(at, 3.4, stage.now.azimuth);
  }

  // Works out where the thing in front is, from how far it has come and how it is turned.
  pose() {
    const { held, stage } = this;
    if (this.mode === 'map') this.poseMap();
    if (!held) return;
    const { obj } = held.actor, g = obj.group, camera = stage.camera.quaternion, middle = RADIUS;
    const tall = 2.25, spot = this.spot(tall / held.zoom, 0.68, (tall + held.open * 1.5) / held.zoom);
    const turned = camera.clone().multiply(euler(held.pitch, 0)).multiply(euler(0, held.yaw + (held.twist ?? 0)));
    const centre = held.from.position.clone().add(V3(0, middle * held.from.scale, 0)).lerp(spot, held.out);
    g.quaternion.slerpQuaternions(held.from.quaternion, turned, smoothstep(held.out, 0.05, 0.95));
    g.scale.setScalar(lerp(held.from.scale, 1, held.out));
    g.position.copy(centre).sub(V3(0, middle * g.scale.x, 0).applyQuaternion(g.quaternion));
    stage.touched();
  }

  // Puts the spool back. With `keep`, another one is about to take its place.
  async release({ keep = false } = {}) {
    const { held, stage } = this;
    if (!held || held.leaving) return;
    const { actor } = held, { obj } = actor, g = obj.group, onMap = this.mode === 'map';
    if (actor.parting) this.leave(actor);
    if (!keep) stage.grip = onMap ? this.map.grip : null;
    if (onMap && !keep && !actor.leaving) { // it shrinks to its place on the map
      held.leaving = true;
      const { open } = held;
      const done = await stage.tween(620, t => {
        held.from = this.mapPlace(actor); held.out = 1 - t; held.open = open * (1 - t); this.map.away = 1 - t;
        obj.openUp(held.open);
        this.pose();
      }, { key: `move ${actor.id}` });
      if (this.held !== held) return;
      this.held = null;
      if (done) { obj.setDetail(false); this.poseMap(); }
      return;
    }
    this.held = null;
    if (held.open) obj.openUp(0);
    obj.setDetail(false);
    if (onMap) { this.poseMap(); return; }
    if (!keep) this.focus(false, 700).then(done => { if (done && !this.held && this.mode !== 'map') stage.setFront(false); });
    const from = { position: g.position.clone(), quaternion: g.quaternion.clone(), scale: g.scale.x };
    const home = actor.leaving ? null : actor.home;
    if (!home) return;
    const end = turnY(home.angle), middle = V3(0, RADIUS, 0);
    const a = from.position.clone().add(middle.clone().applyQuaternion(from.quaternion)), b = home.position.clone().add(middle);
    const done = await stage.tween(760, t => {
      g.quaternion.slerpQuaternions(from.quaternion, end, smoothstep(t, 0, 0.9));
      g.scale.setScalar(lerp(from.scale, home.scale, t));
      g.position.lerpVectors(a, b, t).sub(middle.clone().multiplyScalar(g.scale.x).applyQuaternion(g.quaternion));
      g.position.z += Math.sin(Math.PI * t) * 0.8;
    }, { key: `move ${actor.id}` });
    if (done || this.held?.actor !== actor) stage.room.scene.add(g);
    if (done) this.place(actor, home);
    stage.changed();
  }

  // Takes the reel apart, or puts it together.
  openUp(on) {
    const { held } = this;
    if (!held) return;
    const from = held.open, { obj } = held.actor, yaw = held.yaw, goal = on ? 0.52 : 1.02;
    return this.stage.tween(on ? 1100 : 700, t => {
      held.open = lerp(from, on ? 1 : 0, t);
      held.yaw = lerp(yaw, goal, t);
      obj.openUp(held.open);
      this.pose();
    }, { key: 'open' });
  }

  // Gets ready what a spool needs to be seen from close by, a little at a time while
  // nothing moves. Otherwise the first one that is taken from the shelf comes with a jerk.
  async warm() {
    const { stage } = this, camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50), done = new Set(), ready = new Set();
    const quiet = () => new Promise(go => { const look = () => (stage.pressed || stage.running || this.held || this.mode !== 'shelf' ? setTimeout(look, 300) : go()); setTimeout(look, 30); });
    for (const actor of [...this.actors.values()].sort((a, b) => Boolean(b.obj.bag) - Boolean(a.obj.bag))) {
      const { obj } = actor, kind = `${obj.style} ${obj.coil.material.userData.look} ${Boolean(obj.bag)}`;
      if (done.has(kind)) continue;
      done.add(kind);
      const { group } = obj, parts = [];
      const steps = [() => obj.setDetail(true), () => group.traverse(o => {
        const key = o.isMesh && `${o.material.type} ${o.material.userData.look} ${o.material.transparent} ${o.material.side} ${Boolean(o.material.map)} ${Boolean(o.material.normalMap)}`;
        if (!key || !o.visible || ready.has(key)) return;
        ready.add(key);
        for (const i of [0, 1]) steps.push(() => draw(o, i));
        parts.push(o);
      })];
      const draw = (part, i) => { // one part alone, in its two ways
        const home = group.parent, hidden = [];
        group.traverse(o => { if (o.isMesh && o !== part && o.layers.mask) { hidden.push([o, o.layers.mask]); o.layers.mask = 0; } });
        stage.front.scene.add(group);
        camera.position.copy(group.position).add(V3(2, 2, 5));
        camera.lookAt(group.position.clone().add(V3(0, RADIUS, 0)));
        camera.updateMatrixWorld();
        stage.front.warm(camera, i);
        home.add(group);
        for (const [o, mask] of hidden) o.layers.mask = mask;
      };
      for (const step of steps) {
        await quiet();
        if (actor.leaving || this.actors.get(actor.id) !== actor || !obj.fine && step !== steps[0]) break;
        step();
      }
      if (this.held?.actor !== actor) obj.setDetail(false);
    }
  }

  /* ---------- printing a piece ---------- */

  partNames(kind, count) { return partNames(kind, count); }

  makePiece(kind, spools) {
    const g = new THREE.Group();
    for (const part of pieceParts(kind, spools.length)) {
      const m = new THREE.Mesh(part.geometry, plasticMaterial(spools[part.slot], { bambu: this.bambu, solid: true, layers: true }));
      m.castShadow = m.receiveShadow = true;
      if (m.material.userData.look === 'glow') m.material.emissiveIntensity = this.dusk * 0.45;
      g.add(m);
    }
    return g;
  }

  printView(name) {
    const printer = this.printers[name], { w, h } = this.stage.css, i = this.insets, tall = (h - i.top - i.bottom) / (w - i.left - i.right) > 1.15;
    const box = printer.frame.translate(printer.group.position);
    if (name === 'X1C') { box.min.x -= tall ? 0.1 : 0.7; box.min.y += tall ? 0.3 : -0.2; return this.stage.fit(box, { azimuth: -0.16, polar: 1.4, free: this.insets }); }
    if (tall) box.max.x -= 0.2;
    return this.stage.fit(box, { azimuth: 0.2, polar: 1.37, free: this.insets });
  }

  // `spools` are the ones chosen, in the order of the slots.
  async print({ printer: name, kind, spools, again = false }) {
    const { stage } = this, printer = this.printers[name], before = this.job;
    const entering = this.mode !== 'print', moved = before && before.printer !== name;
    this.mode = 'print';
    if (moved) this.stopPrinter(before);
    const ids = spools.map(s => s.id), job = this.job = { printer: name, kind, spools, using: [...new Set(ids)] };
    // spools that are no longer used go back; the ones inside that are not used hide
    for (const actor of this.actors.values()) {
      if (actor.leaving) continue;
      const slot = ids.indexOf(actor.id), seat = this.seated.get(actor.id);
      if (actor.obj.bag) actor.obj.bag.mesh.visible = slot < 0;
      if (slot >= 0) {
        const to = printer.seat(slot), at = to.position.add(printer.group.position);
        if (actor.obj.group.position.distanceTo(at) > 0.01 || actor.obj.group.scale.x !== 1) this.move(actor, { position: at, angle: 0, scale: 1 }, { ms: 1000, delay: slot * 90, arc: 3.2, lift: 0.8 });
      } else if (seat && seat.printer === name) this.move(actor, { ...seat, scale: 0.001 }, { ms: 350, arc: 0 });
      else if (actor.away || actor.obj.group.position.distanceTo(actor.home.position) > 0.01) this.move(actor, actor.home, { ms: 900, arc: 2.6 });
      actor.away = slot >= 0;
    }
    const colours = spools.map(s => hexes(s)[0]);
    printer.setLamps(colours);
    if (entering || moved) {
      this.hover(null);
      stage.fly(this.printView(name), 1100);
      stage.tween(900, t => { printer.openDoor(t); }, { delay: 350, key: `door ${name}` });
      this.pieceTurn = 0.35;
      stage.grip = { move: dx => { this.pieceTurn += dx * 0.01; this.turnPiece(); }, zoom: f => this.nearer(f), end: () => {} };
    }
    // the new piece grows from the bed and the old one, if there is one, is eaten from below
    const old = printer.piece, same = before && !moved && !again && before.kind === kind && old, piece = this.makePiece(kind, spools);
    printer.piece = piece;
    printer.stand.add(piece);
    this.turnPiece();
    const grow = new THREE.Plane(V3(0, -1, 0), 0), eat = new THREE.Plane(V3(0, 1, 0), 0);
    this.clip(piece, grow);
    if (same) this.clip(old, eat); else if (old) this.drop(old);
    const path = toolPath(kind, spools.length), high = 1.92, turn = V3();
    const title = { phage: 'Phage', virus: 'Virus', helix: 'DNA', cactus: 'Cactus', vase: 'Vase' }[kind], note = `${ids.length} colours`;
    if (calm.matches) printer.nozzleTo(0, 0, high + 0.12);
    const done = await stage.tween(same ? 950 : 3400, t => {
      const h = high * t, row = path[Math.min(path.length - 1, Math.floor(t * path.length))], p = row[Math.floor(t * path.length * row.length * (same ? 0.5 : 1)) % row.length];
      if (!same) { turn.set(p[0], 0, p[1]).applyAxisAngle(Y, this.pieceTurn); printer.nozzleTo(clamp(turn.x, -1.2, 1.2), clamp(turn.z, -1.1, 1.1), h + 0.012); }
      printer.group.updateMatrixWorld();
      grow.constant = printer.bedHeight + h;
      eat.constant = -(printer.bedHeight + h);
      const part = Math.floor(t * 50) / 50;
      if (part !== job.shown) { job.shown = part; printer.say({ title, note, colours, progress: t }); }
    }, { delay: same ? 0 : entering || moved ? 1000 : 250, easing: ease.linear, key: 'print' });
    if (same && old !== printer.piece) this.drop(old);
    if (!done) return;
    this.clip(piece, null);
    printer.say({ title, note: 'Done', colours, progress: 1 });
    if (!same) stage.tween(600, t => printer.nozzleTo(lerp(0, name === 'A1' ? -1.2 : 1.15, t), lerp(0, -0.9 * (name === 'A1' ? 0.4 : 1), t), high + 0.03 + 0.12 * t), { key: 'print' });
  }

  clip(piece, plane) {
    piece.traverse(o => { if (o.isMesh) { o.material.clippingPlanes = plane ? [plane] : null; o.material.clipShadows = true; o.material.side = plane ? THREE.DoubleSide : THREE.FrontSide; o.material.needsUpdate = true; } });
  }

  drop(piece) { piece.traverse(o => { if (o.isMesh) o.material.dispose(); }); piece.removeFromParent(); }
  turnPiece() { const p = this.printers[this.job.printer].piece; if (p) p.rotation.y = this.pieceTurn; this.stage.changed(); }

  stopPrinter(job) {
    const printer = this.printers[job.printer], piece = printer.piece;
    printer.piece = null;
    if (piece) { const from = piece.scale.x; this.stage.tween(350, t => piece.scale.setScalar(Math.max(0.001, from * (1 - t))), {}).then(() => this.drop(piece)); }
    this.stage.tween(700, t => printer.openDoor(1 - t), { key: `door ${job.printer}` });
    for (const actor of this.actors.values()) { const seat = this.seated.get(actor.id); if (seat?.printer === job.printer && !this.job?.using.includes(actor.id)) this.move(actor, seat, { ms: 500, arc: 0 }); }
  }

  nearer(f) { const { goal, home } = this.stage; goal.distance = clamp(goal.distance / f, home.distance * 0.18, home.distance); this.stage.wake(); }

  /* ---------- a spool of any size ---------- */

  fitView() {
    const { X1C: a, A1: b } = this.printers, box = a.frame.translate(a.group.position).union(b.frame.translate(b.group.position));
    box.max.z = 4;
    box.min.y = -0.35; // a bit of the bench, where the spools wait
    return this.stage.fit(box, { polar: 1.41, free: this.insets });
  }

  // A spool of this size goes into the AMS of each printer if it fits there. If not, it waits on the bench.
  tryFit(size, verdicts, { now = false } = {}) {
    const { stage } = this, [outer, inner, width] = Object.entries(SIZES).map(([name, { usual }]) => Number(size[name]) || usual);
    this.tried = [size, verdicts];
    if (this.mode !== 'fit') {
      this.mode = 'fit';
      this.hover(null);
      this.samples = new Map();
      this.sampleTurn = 0;
      stage.grip = { move: dx => { this.sampleTurn += dx * 0.01; this.turnSamples(); }, zoom: f => this.nearer(f), end: () => {} };
      stage.fly(this.fitView(), 1100);
    }
    for (const [name, printer] of Object.entries(this.printers)) {
      const verdict = verdicts[name], fits = verdict === 'yes', slot = TRIED[name], at = printer.group.position, measures = `${outer} ${inner} ${width}`;
      let sample = this.samples.get(name);
      const fresh = !sample;
      if (fresh) { this.samples.set(name, sample = Object.assign(new Sample(), { inside: 0 })); stage.room.scene.add(sample.group); }
      const { group } = sample, resized = sample.measures !== measures;
      if (resized) { sample.measures = measures; sample.shape(outer, inner, width); }
      sample.paint(VERDICT[verdict]);
      // the AMS holds a spool from below, and the AMS lite by its hole
      const seat = printer.seat(slot).position.add(at).add(V3(0, name === 'X1C' ? sample.radius : RADIUS, 0));
      const bench = V3(at.x + (name === 'X1C' ? 0.25 : 1.65), sample.radius, at.z + (name === 'X1C' ? 2.95 : 2.55));
      const from = fresh ? bench : group.position.clone(), to = fits ? seat : bench, was = sample.inside, far = Math.min(1, from.distanceTo(to) / 2);
      stage.tween(now ? 0 : far > 0.1 ? 1000 : 300, t => {
        const bump = Math.sin(Math.PI * t) * far;
        group.position.lerpVectors(from, to, t).add(V3(0, bump * 0.8, bump * (name === 'X1C' ? 2.6 : 1)));
        group.scale.setScalar(fresh ? Math.max(0.001, t) : resized ? 1 - 0.06 * Math.sin(Math.PI * t) : 1);
        sample.inside = lerp(was, fits ? 1 : 0, t);
        this.turnSamples();
      }, { key: `sample ${name}`, delay: now ? 0 : fresh ? 500 : 0 });
      // the spool that was in that slot makes room for it
      for (const [id, place] of this.seated) if (place.printer === name && place.slot === slot) this.move(this.actors.get(id), { ...place, scale: fits ? 0.001 : 1 }, { ms: now ? 0 : 350, arc: 0 });
      const colours = this.lastSeats[name].map(s => s && hexes(s)[0]);
      if (fits) colours[slot] = VERDICT.yes;
      printer.setLamps(colours);
      printer.say({ title: { yes: 'It fits', no: 'Does not fit', maybe: 'Check it', '': 'Ready' }[verdict], note: `Slot ${slot + 1}`, colours: verdict ? [VERDICT[verdict]] : [] });
    }
    stage.changed();
  }

  // On the bench they turn to the viewer, and inside an AMS they roll.
  turnSamples() {
    for (const { group, wheel, inside } of this.samples.values()) {
      group.rotation.y = (1.12 + this.sampleTurn) * (1 - inside);
      wheel.rotation.x = this.sampleTurn * inside;
    }
    this.stage.changed();
  }

  /* ---------- the map of colours ---------- */

  showMap(on, { dots = [] } = {}) {
    const { stage } = this;
    if (on) {
      this.mode = 'map';
      this.hover(null);
      stage.settle();
      this.map ??= { yaw: 0.5, pitch: 0.32, zoom: 1, out: 0, away: 0, spin: 0, group: new THREE.Group() };
      const map = this.map;
      this.drawMap(dots);
      this.spreadMap();
      stage.setFront(true);
      stage.front.scene.add(map.group);
      this.lights();
      for (const a of this.actors.values()) {
        if (a.leaving) continue;
        for (const t of stage.tweens) if (t.key === `move ${a.id}`) stage.tweens.delete(t);
        const g = a.obj.group;
        a.from = { position: g.position.clone(), quaternion: g.quaternion.clone(), scale: g.scale.x };
        stage.front.scene.add(g);
      }
      map.away = 0;
      stage.grip = map.grip = {
        start: () => { map.spin = 0; },
        move: (dx, dy, time) => { const dt = Math.max(8, time - (map.time ?? time - 16)); map.time = time; map.yaw += dx * 0.007; map.pitch = clamp(map.pitch + dy * 0.005, -0.5, 1.45); map.spin = dx * 0.007 / dt; this.poseMap(); },
        end: () => { if (performance.now() - map.time > 90) map.spin = 0; stage.wake(); },
        zoom: f => { map.zoom = clamp(map.zoom * f, 0.7, 3); this.poseMap(); },
      };
      this.focus(true, 900);
      return stage.tween(1300, t => { map.out = t; this.poseMap(); }, { key: 'map' });
    }
    if (this.mode !== 'map') return Promise.resolve();
    this.mode = 'shelf';
    stage.grip = null;
    const { map } = this, from = map.out;
    this.focus(false, 900);
    this.reframe(1000);
    for (const a of this.actors.values()) { const g = a.obj.group; if (!a.leaving) this.move(a, a.home, { ms: 900 + Math.random() * 250, arc: 0.6 }).then(done => { if (done) stage.room.scene.add(g); }); }
    return stage.tween(900, t => { map.out = from * (1 - t); this.poseMapFrame(); }, { key: 'map' }).then(done => {
      if (!done) return;
      map.group.removeFromParent();
      for (const a of this.actors.values()) if (a !== this.held?.actor) stage.room.scene.add(a.obj.group);
      if (!this.held) stage.setFront(false);
      stage.changed();
    });
  }

  // Colours in the order people see them: hue goes round, strong colours are outside,
  // and light ones are on top.
  spotOf(hex) { const [l, a, b] = lab(hex); return V3(a * 0.0205, (l - 50) * 0.027, -b * 0.0205); }

  drawMap(dots) {
    const { map } = this;
    map.dots = null;
    map.colours = dots;
    for (const o of [...map.group.children]) { o.geometry?.dispose(); o.material?.dispose(); o.removeFromParent(); }
    const ring = new THREE.TorusGeometry(2.05, 0.022, 10, 180), colours = new Float32Array(ring.attributes.position.count * 3), c = new THREE.Color();
    for (let i = 0; i < ring.attributes.position.count; i++) {
      const h = Math.atan2(ring.attributes.position.getY(i), ring.attributes.position.getX(i));
      c.setRGB(...fromLab(66, Math.cos(h) * 52, Math.sin(h) * 52)); c.toArray(colours, i * 3);
    }
    ring.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    ring.rotateX(-Math.PI / 2);
    map.group.add(new THREE.Mesh(ring, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })));
    const pole = new THREE.CylinderGeometry(0.014, 0.014, 2.9, 12, 24), pc = new Float32Array(pole.attributes.position.count * 3);
    for (let i = 0; i < pole.attributes.position.count; i++) { const l = clamp((pole.attributes.position.getY(i) / 2.9 + 0.5) * 100, 3, 97); c.setRGB(...fromLab(l, 0, 0)); c.toArray(pc, i * 3); }
    pole.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3));
    map.group.add(new THREE.Mesh(pole, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })));
    if (dots.length) {
      const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 20, 14), new THREE.MeshStandardMaterial({ roughness: 0.6 }), dots.length), at = new THREE.Matrix4();
      dots.forEach((dot, i) => { m.setMatrixAt(i, at.makeTranslation(this.spotOf(dot.hex[0]))); m.setColorAt(i, c.set(dot.hex[0])); });
      m.castShadow = true;
      map.group.add(m);
      map.dots = m;
    }
  }

  // Spools of the same colour would be one inside the other, so they make room for each other.
  spreadMap() {
    const all = [...this.actors.values()].filter(a => !a.leaving), own = all.map(a => this.spotOf(hexes(a.obj.spool)[0])), gap = V3();
    this.map.size = clamp(0.37 - all.length * 0.003, 0.15, 0.34);
    const least = this.map.size * 1.5;
    all.forEach((a, i) => { a.spot = own[i].clone().add(V3(Math.cos(i * 2.4), Math.sin(i * 1.7), Math.sin(i * 2.4)).multiplyScalar(0.004)); });
    for (let turn = 0; turn < 40; turn++) {
      for (let i = 0; i < all.length; i++) {
        for (let j = 0; j < i; j++) {
          const long = gap.subVectors(all[i].spot, all[j].spot).length();
          if (long >= least || !long) continue;
          gap.multiplyScalar((least - long) / long * 0.25);
          all[i].spot.add(gap); all[j].spot.sub(gap);
        }
      }
      all.forEach((a, i) => a.spot.lerp(own[i], 0.06));
    }
  }

  poseMapFrame() {
    const { map, stage } = this, held = this.held;
    this.held = null; // the map keeps its own place while a spool is in front
    const base = map.base = this.spot(3.5 / map.zoom, 0.86, 4.9 / map.zoom);
    this.held = held;
    map.group.position.copy(base);
    map.group.quaternion.copy(stage.camera.quaternion).multiply(euler(map.pitch, 0)).multiply(euler(0, map.yaw));
    map.group.scale.setScalar(Math.max(0.001, map.out * (1 - map.away)));
    stage.touched();
  }

  // Where a spool is on the map.
  mapPlace(actor) {
    const { map, stage } = this, { size } = map, quaternion = stage.camera.quaternion.clone().multiply(euler(0.12, 1.0));
    const position = (actor.spot ?? this.spotOf(hexes(actor.obj.spool)[0])).clone().applyQuaternion(map.group.quaternion).add(map.base);
    return { position: position.sub(V3(0, RADIUS * size, 0).applyQuaternion(quaternion)), quaternion, scale: size };
  }

  poseMap() {
    this.poseMapFrame();
    const { map } = this;
    let i = 0;
    for (const a of this.actors.values()) {
      if (a.leaving || a === this.held?.actor || !a.from) continue;
      const s = smoothstep(clamp(map.out * 1.6 - (i++ % 12) * 0.05, 0, 1), 0, 1), g = a.obj.group, place = this.mapPlace(a);
      g.quaternion.slerpQuaternions(a.from.quaternion, place.quaternion, s);
      g.position.lerpVectors(a.from.position, place.position, s);
      g.scale.setScalar(Math.max(0.001, lerp(a.from.scale, place.scale, s) * (1 - map.away)));
    }
  }

  /* ---------- going back to the shelf ---------- */

  async toShelf() {
    if (this.held) this.release();
    if (this.mode === 'print') {
      const { job, stage } = this;
      for (const t of stage.tweens) if (t.key === 'print') { stage.tweens.delete(t); t.done(false); }
      this.job = null;
      this.mode = 'shelf';
      stage.grip = null;
      for (const actor of this.actors.values()) if (actor.away) { actor.away = false; if (actor.obj.bag) actor.obj.bag.mesh.visible = true; this.move(actor, actor.home, { ms: 900, arc: 2.4, lift: 0.4 }); }
      this.stopPrinter(job);
      this.printers[job.printer].rest();
      this.showLoads();
      return this.reframe(1000);
    }
    if (this.mode === 'fit') {
      const { stage } = this;
      this.mode = 'shelf';
      stage.grip = null;
      for (const [name, sample] of this.samples) { const from = sample.group.scale.x; stage.tween(400, t => sample.group.scale.setScalar(Math.max(0.001, from * (1 - t))), { key: `sample ${name}` }).then(() => sample.dispose()); }
      for (const [id, place] of this.seated) if (this.actors.get(id).obj.group.scale.x !== 1) this.move(this.actors.get(id), place, { ms: 500, arc: 0 });
      this.showLoads();
      return this.reframe(1000);
    }
    if (this.mode === 'map') return this.showMap(false);
    return this.reframe();
  }

  /* ---------- light ---------- */

  setNight(on, ms = 900) {
    const from = this.dusk, goal = on ? 1 : 0;
    if (from === goal) return;
    this.stage.tween(ms, t => {
      this.dusk = lerp(from, goal, t);
      this.shop.setNight(this.dusk);
      this.printers.X1C.setGlow(0.35 + 0.65 * this.dusk);
      this.printers.A1.setGlow(this.dusk);
      for (const a of this.actors.values()) a.obj.setDusk(this.dusk);
    }, { key: 'night' });
  }

  /* ---------- what moves by itself ---------- */

  live(dt) {
    const turning = this.held ?? (this.mode === 'map' ? this.map : null);
    if (!turning || this.stage.pressed || Math.abs(turning.spin) < 0.00004) return false;
    turning.yaw += turning.spin * dt;
    turning.spin *= Math.exp(-dt / 320);
    this.pose();
    return 'front';
  }
}

// CIELAB to linear RGB.
function fromLab(l, a, b) {
  const y = (l + 16) / 116, f = t => (t > 6 / 29 ? t ** 3 : (t - 4 / 29) * 3 * (6 / 29) ** 2);
  const [X, Y2, Z] = [f(y + a / 500) * 0.95047, f(y), f(y - b / 200) * 1.08883];
  return [3.2404542 * X - 1.5371385 * Y2 - 0.4985314 * Z, -0.969266 * X + 1.8760108 * Y2 + 0.041556 * Z, 0.0556434 * X - 0.2040259 * Y2 + 1.0572252 * Z].map(v => clamp(v, 0, 1));
}
