// Traffic lights on the big crossings: where they stand, whose turn it is, and who went through on red.
import * as THREE from 'three';
import { merge, glowMat } from './city3d.js';
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** Seconds: one direction's green, its amber, and a short pause with everyone on red. */
export const GREEN = 14, AMBER = 2.5, PAUSE = 1.5, HALF = GREEN + AMBER + PAUSE;

/** Which crossings have lights, and the stop line and zebra on every arm. Worked out from the map alone, so the road painter, the traffic and the map screen agree. */
export function signalPlan(nav, surf) {
  if (nav.signals) return nav.signals; const all = new Map(), used = [];
  nav.adj.forEach((adj, n) => {
    const main = adj.filter(([, id]) => nav.edges[id].rank <= 1 && nav.edges[id].len > 24), arms = adj.filter(([, id]) => nav.edges[id].rank <= 3 && nav.edges[id].len > 18), [x, z] = nav.nodes[n];
    if (arms.length < 3 || main.length < 2 || used.some(q => Math.hypot(q[0] - x, q[1] - z) < 110)) return; used.push([x, z]);
    const node = { n, x, z, off: n * 7 % 30, arms: new Map(), busy: 0, street: '', cross: '' }; let ref = null;
    for (const [, id] of arms) { const e = nav.edges[id], far = e.a === n, a = nav.at(e, far ? Math.min(9, e.len) : Math.max(0, e.len - 9)), ang = Math.atan2(a.x - x, -(a.z - z)); ref ??= ang; const stop = Math.min(e.len * .45, e.w / 2 + 5.2); node.arms.set(id, { e, far, ang, group: Math.abs(Math.cos(ang - ref)) > .7 ? 0 : 1, stop, zebra: stop - 1.75 }); node.busy = Math.max(node.busy, surf.info[id].busy + (3 - e.rank) * .06); if (!node.street) node.street = e.name; else if (e.name && e.name !== node.street) node.cross ||= e.name; }
    all.set(n, node);
  });
  // a traffic inspector only at a few of the busiest, well apart
  const posts = []; for (const s of [...all.values()].sort((a, b) => b.busy * b.arms.size - a.busy * a.arms.size)) if (posts.length < 7 && s.busy > .7 && !posts.some(p => Math.hypot(p.x - s.x, p.z - s.z) < 420)) { s.police = true; posts.push(s); }
  return nav.signals = all;
}

export class Signals {
  constructor(scene, nav, surf, solids) {
    this.nav = nav; this.at = signalPlan(nav, surf); this.t = 0; this.last = -1; const poles = this.poles = [];
    for (const node of this.at.values()) for (const [, arm] of node.arms) { if (arm.e.one && arm.far) continue; const { e, far, stop, group } = arm, p = nav.at(e, far ? stop : e.len - stop), dir = far ? -1 : 1, o = (e.w / 2 + .5) * dir, x = p.x + p.dz * o, z = p.z - p.dx * o; if (surf.near(x, z).sd > .15) poles.push({ x, z, ry: Math.atan2(-p.dx * dir, -p.dz * dir), side: Math.atan2(-p.dz * dir, p.dx * dir), node, group });
      const fx = node.x + p.dx * dir * (e.w / 2 + 5) + p.dz * o, fz = node.z + p.dz * dir * (e.w / 2 + 5) - p.dx * o, sd = surf.near(fx, fz).sd; if (sd > .25 && sd < 2.3 && (!solids || solids.free(fx, fz, .3))) poles.push({ x: fx, z: fz, ry: Math.atan2(-p.dx * dir, -p.dz * dir), side: 0, node, group, again: true }); } // a second one across the crossing, for whoever is first at the line
    if (solids) for (const p of poles) solids.add({ x: p.x, z: p.z, r: .13, kind: 'pole' });
    const col = (g, c) => { g.deleteAttribute('uv'); g = g.toNonIndexed(); const a = new Float32Array(g.attributes.position.count * 3), k = new THREE.Color(c); for (let i = 0; i < a.length; i += 3) k.toArray(a, i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }, bx = (w, h, d, x, y, z, c) => col(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), n = Math.max(1, poles.length), mesh = (g, m, c) => { const q = new THREE.InstancedMesh(g, m, c); q.frustumCulled = false; scene.add(q); return q; };
    const body = mesh(merge([...Array.from({ length: 8 }, (_, i) => col(new THREE.CylinderGeometry(.07, .07, .5, 10).translate(0, .25 + i * .5, 0), i % 2 ? '#1c1d20' : '#e3b422')), col(new THREE.CylinderGeometry(.13, .16, .16, 10).translate(0, .08, 0), '#55585c'), bx(.42, 1.16, .26, 0, 3.52, .08, '#17181b'), bx(.52, 1.26, .03, 0, 3.52, -.04, '#24262a'), ...[0, 1, 2].map(i => bx(.32, .03, .22, 0, 4.04 - i * .36, .3, '#0e0f11'))]), new THREE.MeshLambertMaterial({ vertexColors: true }), n); body.castShadow = true;
    const box = mesh(merge([bx(.24, .46, .16, 0, 2.35, .14, '#17181b')]), new THREE.MeshLambertMaterial({ vertexColors: true }), n); // for people on foot, facing across the road
    this.lamps = mesh(new THREE.CircleGeometry(.135, 18), new THREE.MeshBasicMaterial({ toneMapped: false }), n * 3); this.walk = mesh(new THREE.CircleGeometry(.075, 14), new THREE.MeshBasicMaterial({ toneMapped: false }), n * 2);
    { const g = new THREE.PlaneGeometry(1.5, 1.5); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(1), 3)); this.halo = mesh(g, glowMat(), n); }
    const o = new THREE.Object3D(), put = (m, i, x, y, z, ry) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }, black = new THREE.Color(0, 0, 0);
    poles.forEach((p, i) => { const { x, z, ry, side } = p, s = Math.sin(ry), c = Math.cos(ry); put(body, i, x, .19, z, ry); put(box, i, x, p.again ? -9 : .19, z, side); this.halo.setColorAt(i, black); for (let k = 0; k < 3; k++) { put(this.lamps, i * 3 + k, x + s * .22, 4.07 - k * .36, z + c * .22, ry); this.lamps.setColorAt(i * 3 + k, black); } for (let k = 0; k < 2; k++) { put(this.walk, i * 2 + k, x + Math.sin(side) * .23, p.again ? -9 : 2.64 - k * .2, z + Math.cos(side) * .23, side); this.walk.setColorAt(i * 2 + k, black); } });
    this.o = o; this.put = put; const C = l => l.map(c => new THREE.Color(c)); this.on = C(['#ff3422', '#ffb21c', '#37e07a']); this.off = C(['#3a0d0a', '#33240a', '#0a2c18']); this.glow = C(['#7a140c', '#6b4509', '#0f5a2c']); this.black = black;
  }
  phase(node, group) { const c = (this.t + node.off) % (HALF * 2); return group ? (c + HALF) % (HALF * 2) : c; }
  /** 0 red, 1 amber, 2 green for one arm of a crossing. */
  light(node, group) { const s = this.phase(node, group); return s < GREEN ? 2 : s < GREEN + AMBER ? 1 : 0; }
  /** How long it has been red, and how long until it changes. */
  redFor(node, group) { return Math.max(0, this.phase(node, group) - GREEN - AMBER); }
  left(node, group) { const s = this.phase(node, group); return s < GREEN ? GREEN - s : s < GREEN + AMBER ? GREEN + AMBER - s : HALF * 2 - s; }
  /** May people walk over this arm now, with `need` seconds to spare? */
  mayWalk(node, arm, need = 5) { return this.redFor(node, arm.group) > .8 && this.left(node, arm.group) > need; }
  /** The light in front of someone riding along a street: { node, arm, d } with d metres to the stop line. */
  ahead(edge, s, h) { const a = this.nav.at(edge, s), dir = Math.sin(h) * a.dx - Math.cos(h) * a.dz, node = Math.abs(dir) < .5 ? null : this.at.get(dir > 0 ? edge.b : edge.a), arm = node?.arms.get(edge.id); return arm ? { node, arm, d: (dir > 0 ? edge.len - s : s) - arm.stop } : null; }
  /** Watch the rider. Reports a jumped light once they are really into the crossing; turning left on red, or easing over the line, is let go. */
  watch(P, road) {
    const J = this.jump; if (J) { const gone = Math.hypot(P.x - J.x, P.z - J.z); if (gone > 40 || performance.now() - J.at > 9000) this.jump = null; else if (gone > J.need && P.v > 1.5) { this.jump = null; if (wrap(P.h - J.h) > -.55) return { node: J.node, kind: 'red' }; } }
    const a = road && road.d < road.edge.w / 2 + 1 ? this.ahead(road.edge, road.s, P.h) : null, was = this.was; this.was = a && { id: road.edge.id, d: a.d };
    if (a && was?.id === road.edge.id && was.d > 0 && a.d <= 0 && was.d - a.d < 3 && P.v > 1.5 && this.redFor(a.node, a.arm.group) > .7) this.jump = { node: a.node, x: P.x, z: P.z, h: P.h, need: a.arm.stop * .95, at: performance.now() };
    return null;
  }
  update(dt, P, night) {
    this.t += dt; const k = Math.floor(this.t * 4); if (k === this.last) return; this.last = k; const { on, off, glow, black } = this;
    this.poles.forEach((p, i) => { const l = this.light(p.node, p.group), left = this.left(p.node, p.group), go = l === 0 && this.redFor(p.node, p.group) > .8; for (let j = 0; j < 3; j++) this.lamps.setColorAt(i * 3 + j, (j === l ? on : off)[j]);
      this.walk.setColorAt(i * 2, go ? off[0] : on[0]); this.walk.setColorAt(i * 2 + 1, go && (left > 5 || k % 2) ? on[2] : off[2]); this.halo.setColorAt(i, night ? glow[l] : black); this.put(this.halo, i, p.x + Math.sin(p.ry) * .27, 4.07 - l * .36, p.z + Math.cos(p.ry) * .27, p.ry); });
    for (const m of [this.lamps, this.walk, this.halo]) m.instanceColor.needsUpdate = true; this.halo.instanceMatrix.needsUpdate = true; this.halo.visible = night > .01; this.halo.material.color.setScalar(night);
  }
}
