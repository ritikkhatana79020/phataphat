// The traffic inspector: posted at a few busy crossings. Mostly watches, strolls and waves traffic on; now and then a whistle, for someone who earned it.
import * as THREE from 'three';
import { Figure } from './figure.js';
const V = () => new THREE.Vector3(), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), R = Math.random;
export const WORDS = {
  red: [['ओ भाऊ! सिग्नल लाल आहे!', 'That light was red'], ['थांब! लाल दिवा दिसत नाही का?', 'Can’t you see the red light?']],
  crash: [['अरे, बघून चालव!', 'Watch where you’re going']],
  fast: [['हळू! शर्यत नाही ही!', 'Slow down, this isn’t a race']],
  walk: [['फूटपाथवरून गाडी नको!', 'Keep off the footpath']],
};
export class Police {
  constructor({ scene, sig, nav, surf, solids, sounds }) {
    Object.assign(this, { sig, nav, surf, solids, sounds, node: null, act: null, rest: 0, count: 0, t: 0, now: 0, say: null });
    this.f = new Figure({ shirt: '#f4f3ee', leg: '#9a8258', skin: '#8a5a3c', peak: true, kit: true, size: 1.02 }); this.f.root.visible = false; scene.add(this.f.root);
    this.posts = [...sig.at.values()].filter(n => n.police);
  }
  /** Footpath spots on one corner, a few steps apart. */
  corner(node) {
    for (const [, arm] of [...node.arms].sort((a, b) => b[1].e.w - a[1].e.w)) { const { e, far, stop } = arm, dir = far ? -1 : 1, spots = []; for (const k of [.9, 2.6, 4.4, 6.2, 8]) { const p = this.nav.at(e, far ? stop + k : e.len - stop - k), o = (e.w / 2 + .85) * dir, x = p.x + p.dz * o, z = p.z - p.dx * o, sd = this.surf.near(x, z).sd; if (sd > .4 && sd < 2.2 && this.solids.free(x, z, .32)) spots.push([x, z]); else if (spots.length) break; } if (spots.length > 1) return { spots, arm }; }
    return null;
  }
  post(node) { const c = this.corner(node); this.node = node; this.spot = c; this.act = null; this.f.root.visible = !!c; if (!c) return; this.i = 1; this.f.place(...c.spots[1], this.towards(node)); this.task = 'stand'; this.t = 6 + R() * 8; }
  towards(q) { return Math.atan2(q.x - this.f.x, -(q.z - this.f.z)); }
  /** Someone broke a rule here. Most of the time he sees it; he never whistles twice in a row. Returns true if he will react. */
  report(who, kind, mine) {
    if (!this.f.root.visible || this.act || this.rest > 0 || Math.hypot(who.x - this.f.x, who.z - this.f.z) > 42 || R() > (mine ? .85 : .4)) return false;
    this.act = { who, kind, mine, u: 0, step: 'turn', pick: WORDS[kind][this.count++ % WORDS[kind].length] }; this.rest = (mine ? 11 : 24) + R() * 14; return true;
  }
  update(dt, P) {
    this.now += dt; if (Math.hypot(P.x - (this.px ?? 1e9), P.z - (this.pz ?? 1e9)) > 30) this.begun = false; this.px = P.x; this.pz = P.z; this.rest = Math.max(0, this.rest - dt); const { f } = this;
    if (!this.node || Math.hypot(this.node.x - P.x, this.node.z - P.z) > 150) { const n = this.posts.find(n => { const d = Math.hypot(n.x - P.x, n.z - P.z); return d < 130 && (d > 60 || !this.begun); }); if (n && n !== this.node) this.post(n); else if (!n && this.node) { this.node = null; f.root.visible = false; } }
    this.begun = true; if (!f.root.visible) return; const [L, Q] = f.arms, near = (a, w, k = 5) => a.w += THREE.MathUtils.clamp(w - a.w, -k * dt, k * dt); let left = 0, right = 0, mouth = false; f.look = f.nod = f.bend = 0;
    if (this.act) {
      const A = this.act, w = A.who, d = Math.hypot(w.x - f.x, w.z - f.z), h = Math.atan2(w.x - f.x, -(w.z - f.z)); A.u += dt; const off = wrap(h - f.h); f.look = THREE.MathUtils.clamp(-off, -.9, .9) * -1; if (Math.abs(off) > .5 || A.step === 'turn') f.face(h, dt); else f.v = 0;
      if (A.step === 'turn' && (A.u > .45 || Math.abs(off) < .3 && A.u > .2)) { A.step = 'whistle'; A.u = 0; }
      else if (A.step === 'whistle') { right = 1; f.ahead(.03, 1.545, .165, Q.at); mouth = Q.w > .8; if (mouth && !A.blown) { A.blown = true; this.sounds.whistle(f.x, f.z); } if (A.u > 1.55) { A.step = 'shout'; A.u = 0; } }
      else if (A.step === 'shout') { right = 1; const k = Math.sin(A.u * 9) * .05 * (A.u < 1.6 ? 1 : 0); f.ahead(.2, 1.42 + k, .56, Q.at); f.bend = .07; if (A.u > .25 && !A.said) { A.said = true; if (d < 60) { this.sounds.command(f.x, f.z); if (A.mine) this.say?.(`${A.pick[0]} ${A.pick[1]}`); } } if (A.u > 2) { this.act = null; this.task = 'stand'; this.t = 5 + R() * 6; } }
    } else {
      this.t -= dt; const { arm, spots } = this.spot;
      if (this.t < 0) { const q = R(); if (q < .42 && spots.length > 1) { this.task = 'stroll'; this.i = this.i ? Math.floor(R() * 2) * 0 : 1 + Math.floor(R() * (spots.length - 1)); this.t = 25; } else if (q < .75) { this.task = 'direct'; this.t = 4.5; } else { this.task = 'stand'; this.t = 7 + R() * 12; this.away = (R() - .5) * 1.6; } }
      if (this.task === 'stroll') { if (f.walk(...spots[this.i], dt, .85)) { this.task = 'stand'; this.t = 6 + R() * 10; this.away = (R() - .5) * 1.2; } else f.look = Math.sin(this.now * .7) * .35; }
      else if (this.task === 'direct') { // palm out to those on red, or beckoning those on green
        const go = this.sig.light(this.node, arm.group) === 2, p = this.nav.at(arm.e, arm.far ? arm.stop + 12 : arm.e.len - arm.stop - 12); f.face(Math.atan2(p.x - f.x, -(p.z - f.z)), dt); const s = Math.sin(this.now * 4.2) * .5 + .5; if (go) { left = 1; f.ahead(-.34 + s * .3, 1.24 + s * .2, .42 - s * .12, L.at); } else { right = 1; f.ahead(.17, 1.44, .55, Q.at); } if (this.t < .6) left = right = 0;
      } else { f.face(this.towards(this.node) + (this.away || 0), dt); f.look = Math.sin(this.now * .42) * .55 + Math.sin(this.now * 1.1) * .1; left = right = 1; f.ahead(-.07, .93, -.17, L.at); f.ahead(.07, .91, -.18, Q.at); } // hands behind his back
    }
    near(L, left, 3.4); near(Q, right, this.act ? 5.5 : 3.4); if (f.whistle) f.whistle.visible = mouth; f.update(dt, this.surf);
  }
}
