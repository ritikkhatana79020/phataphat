// One person with working joints: walks without sliding, leans, looks, and puts their hands exactly where they are told.
import * as THREE from 'three';
import { G, HIP, SH, SKINS } from './people.js';
import { B, C, S, limb, hull } from './shapes.js';
import { merge } from './city3d.js';
import { WALK } from './surface.js';
const ROAD = .03, clamp = THREE.MathUtils.clamp, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DOWN = V(0, -1, 0), geos = new Map(), mats = new Map(), geo = (k, make) => geos.get(k) || (geos.set(k, make()), geos.get(k)), mat = c => mats.get(c) || (mats.set(c, new THREE.MeshLambertMaterial({ vertexColors: true, color: c })), mats.get(c));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const d = V(), e = V(), n = V(), q = new THREE.Quaternion();
/** Bend a two-part limb so its end lands on `target` (in the space the limb hangs in). `pole` is the way the elbow or knee points. */
export function reach(upper, lower, target, l1, l2, pole) {
  d.copy(target).sub(upper.position); const D = clamp(d.length(), Math.abs(l1 - l2) + .14, l1 + l2 - .003); d.normalize();
  const c = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1); n.copy(pole).addScaledVector(d, -pole.dot(d)); if (n.lengthSq() < 1e-6) n.set(1, 0, 0); n.normalize();
  e.copy(d).multiplyScalar(l1 * c).addScaledVector(n, l1 * Math.sqrt(1 - c * c)); d.multiplyScalar(D).sub(e).normalize(); e.normalize();
  upper.quaternion.setFromUnitVectors(DOWN, e); lower.quaternion.setFromUnitVectors(DOWN, d.applyQuaternion(q.copy(upper.quaternion).invert()));
}

const extras = {
  apron: () => merge([B(.31, .3, .015, 0, 1.2, -.158, '#fff'), B(.37, .5, .015, 0, .84, -.166, '#fff', .03), B(.4, .035, .3, 0, 1.06, 0, '#e4e0d8')]),
  cap: () => merge([S(.128, 0, 1.68, .008, '#fff', .82), B(.17, .014, .12, 0, 1.69, -.15, '#e9e5dc', .12)]),
  peak: () => merge([C(.126, .122, .07, 0, 1.715, .006, '#f7f6f1', 18), C(.165, .13, .05, 0, 1.775, .002, '#f7f6f1', 18), C(.127, .127, .022, 0, 1.69, .006, '#26262b', 18), B(.17, .012, .1, 0, 1.685, -.145, '#17171a', .3), S(.016, 0, 1.735, -.125, '#d8b040')]),
  kit: () => merge([hull([[.125, .96], [.138, 1.1], [.128, 1.35], [.05, 1.43], [-.06, 1.43], [-.128, 1.33], [-.138, 1.1], [-.125, .96]], .376, '#c9e03c', .074), hull([[.132, 1.0], [.134, 1.05], [-.134, 1.05], [-.132, 1.0]], .38, '#e6eaec', .076), hull([[.139, 1.16], [.137, 1.21], [-.137, 1.21], [-.139, 1.16]], .38, '#e6eaec', .076), hull([[.102, .845], [.108, .885], [-.108, .885], [-.102, .845]], .376, '#4a2f1c', .076), limb([.1, 1.42, -.1], [.03, 1.26, -.215], .008, '#26262b', 5)]),
  whistle: () => merge([S(.016, 0, 1.6, -.17, '#d9dde0'), B(.014, .012, .04, 0, 1.605, -.145, '#d9dde0')]),
  toque: () => merge([C(.118, .114, .1, 0, 1.74, .008, '#fff', 16), S(.145, 0, 1.82, .008, '#fff', .6)]),
};
export class Figure {
  constructor(o = {}) {
    const part = (k, c, to, x = 0, y = 0, z = 0, make = G[k]) => { const m = new THREE.Mesh(geo(k, make), mat(c)); m.position.set(x, y, z); m.castShadow = true; to.add(m); return m; }, joint = (to, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); to.add(g); return g; };
    const shirt = o.shirt || '#d8d4ca', skin = o.skin || SKINS[1], leg = o.leg || '#2b3350', root = this.root = new THREE.Group(), trunk = this.trunk = joint(root, 0, HIP, 0); trunk.rotation.order = root.rotation.order = 'YXZ'; root.scale.setScalar(o.size || 1);
    part(o.body || 'shirt', shirt, trunk, 0, -HIP); this.head = joint(trunk, 0, 1.47 - HIP, 0); part('head', skin, this.head, 0, -1.47); part(o.bun ? 'bun' : 'hair', '#fff', this.head, 0, -1.47); for (const k of ['cap', 'toque', 'peak']) if (o[k]) part(k, o[k], this.head, 0, -1.47, 0, extras[k]); if (o.kit) { part('kit', '#fff', trunk, 0, -HIP, 0, extras.kit); this.whistle = part('whistle', '#fff', this.head, 0, -1.47, 0, extras.whistle); this.whistle.visible = false; } if (o.apron) part('apron', o.apron, trunk, 0, -HIP, 0, extras.apron);
    this.arms = [-1, 1].map(s => { const up = joint(trunk, s * .215, SH - HIP, 0), low = joint(up, 0, -.27, 0); part('arm', shirt, up); part('fore', skin, low); return { up, low, s, w: 0, at: V(), t: V() }; });
    this.legs = [-1, 1].map(s => { const up = joint(root, s * .085, HIP, 0), low = joint(up, 0, -.42, 0); part('thigh', leg, up); part('shin', leg, low); return { up, low, s }; });
    Object.assign(this, { x: 0, z: 0, y: WALK, h: 0, v: 0, ph: 0, bend: 0, lean: 0, yaw: 0, look: 0, turn: 0, nod: 0, path: [], t: Math.random() * 9 });
  }
  place(x, z, h, y = WALK) { Object.assign(this, { x, z, h, y, v: 0, path: [] }); return this; }
  /** Walk towards a spot. True once there. */
  walk(x, z, dt, speed = 1.45, stop = true) {
    const dx = x - this.x, dz = z - this.z, D = Math.hypot(dx, dz); if (D < (stop ? .03 : .22)) { if (stop) this.v = 0; return true; }
    const off = wrap(Math.atan2(dx, -dz) - this.h); if (D > .12) this.h += clamp(off, -5.2 * dt, 5.2 * dt); const want = Math.min(speed, stop ? .16 + D * 2.4 : speed) * clamp(1.25 - Math.abs(off) * 1.1, 0, 1); this.v += clamp(want - this.v, -4.5 * dt, 3.2 * dt); const go = Math.min(D, this.v * dt); this.x += dx / D * go; this.z += dz / D * go; return false;
  }
  face(h, dt) { const off = wrap(h - this.h); this.h += clamp(off, -4.2 * dt, 4.2 * dt); this.v = Math.max(0, this.v - dt * 5); return Math.abs(off) < .06; }
  /** Pose everything. Hands with w > 0 are pulled to a point in the world, the rest hang and swing. */
  update(dt, surf) {
    this.t += dt; const k = Math.min(1, dt * 7); this.lean += (this.bend - this.lean) * k; this.yaw += (this.look - this.yaw) * k; if (surf) { const g = surf.near(this.x, this.z).sd > 0 ? WALK : ROAD; this.y += clamp(g - this.y, -1.1 * dt, 1.1 * dt); }
    const go = Math.min(1, this.v / .35), A = clamp(.17 + this.v * .19, 0, .46) * go; this.ph += 6.283 * this.v * dt / Math.max(.5, 3.36 * Math.sin(clamp(.17 + this.v * .19, 0, .46))); const s = Math.sin(this.ph), c = Math.cos(this.ph), breath = Math.sin(this.t * 1.7) * .004;
    this.root.position.set(this.x, this.y - Math.abs(s) * A * A * .4, this.z); this.root.rotation.y = -this.h; this.trunk.rotation.set(-this.lean - A * .08, -s * A * .14, Math.sin(this.t * .55) * .008); this.trunk.position.y = HIP + breath; this.head.rotation.set(this.lean * .6 - this.nod, -this.yaw, 0);
    this.legs.forEach(l => { const S1 = s * l.s, C1 = c * l.s; l.up.rotation.x = S1 * A + this.lean * .1; l.low.rotation.x = -.03 - Math.max(0, C1) * A * 1.7; });
    this.root.updateWorldMatrix(false, true); for (const a of this.arms) { a.t.set(a.s * .245, SH - HIP - .53, -.045 + s * a.s * A * .5); if (a.w > 0) a.t.lerp(e2.copy(a.at).applyMatrix4(inv.copy(this.trunk.matrixWorld).invert()), a.w); reach(a.up, a.low, a.t, .27, .28, POLE[a.s]); }
  }
  /** A point in front of them, in the world: x to their right, y above the ground they stand on, z ahead. */
  ahead(x, y, z, out = V()) { const s = Math.sin(this.h), c = Math.cos(this.h), k = this.root.scale.x; return out.set(this.x + (c * x + s * z) * k, this.y + y * k, this.z + (s * x - c * z) * k); }
}
const e2 = V(), inv = new THREE.Matrix4(), POLE = { [-1]: V(-.45, -.5, .75), 1: V(.45, -.5, .75) };

/** The order itself: a brown paper bag with rope handles and a sticker. Its origin is the middle of the bag. */
export function makeParcel() {
  const g = new THREE.Group(), m = new THREE.Mesh(merge([B(.28, .22, .19, 0, 0, 0, '#c79a63'), B(.285, .035, .195, 0, .095, 0, '#b88a54'), B(.13, .1, .004, 0, -.015, .097, '#d3202c'), B(.13, .1, .004, 0, -.015, -.097, '#d3202c'), B(.09, .02, .005, 0, 0, .098, '#ffffff'), B(.09, .02, .005, 0, 0, -.098, '#ffffff'), B(.05, .12, .003, .1, .13, .06, '#fbfaf4', -.2),
    ...[-.06, .06].flatMap(z => [limb([-.06, .1, z], [-.045, .165, z], .006, '#8c6a42', 5), limb([.06, .1, z], [.045, .165, z], .006, '#8c6a42', 5), limb([-.045, .165, z], [.045, .165, z], .006, '#8c6a42', 5)])]), new THREE.MeshLambertMaterial({ vertexColors: true })); m.castShadow = true; g.add(m); g.visible = false; return g;
}
