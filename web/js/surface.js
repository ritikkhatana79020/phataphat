// What the ground is like at any point: height, grip, water, mud. The bike, the traffic and the road art all read this,
// so what you see is what you feel. No drawing here, which also lets the tests run it.
export const ROAD = .03, WALK = .19, KERB = WALK - ROAD;
export const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const CELL = 20, FC = 8;

/** How each neighbourhood keeps its roads (0 = freshly laid, 1 = badly broken), how busy it is, and how low it lies. */
const AREAS = { 'Bandra station': [.8, .95, .8], 'Linking Road': [.42, .9, .35], 'Hill Road': [.55, .8, .45], 'Khar': [.55, .5, .6], 'Pali Hill': [.22, .25, .1], 'Carter Road': [.15, .4, .3], 'Bandstand': [.12, .35, .25], 'Mount Mary': [.35, .3, .1], 'Bandra Fort': [.3, .15, .3] };

export class Surface {
  constructor(nav, city) {
    this.nav = nav; this.seg = new Map(); this.grid = new Map(); this.wet = 0;
    this.holes = []; this.humps = []; this.pools = []; this.muds = []; this.works = []; this.ramps = []; this.decals = []; this.broken = [];
    for (const e of nav.edges) for (let i = 1; i < e.pts.length; i++) {
      const [ax, az] = e.pts[i - 1], [bx, bz] = e.pts[i], m = e.w / 2 + 5;
      for (let gx = Math.floor((Math.min(ax, bx) - m) / CELL); gx <= Math.floor((Math.max(ax, bx) + m) / CELL); gx++) for (let gz = Math.floor((Math.min(az, bz) - m) / CELL); gz <= Math.floor((Math.max(az, bz) + m) / CELL); gz++) { const k = gx * 65536 + gz; (this.seg.get(k) || this.seg.set(k, []).get(k)).push([e, i]); }
    }
    this.info = nav.edges.map(e => {
      const m = nav.at(e, e.len / 2); let best = 1e9, area = 'Khar'; for (const k of city.marks) { const d = Math.hypot(k.at[0] - m.x, k.at[1] - m.z); if (d < best) { best = d; area = k.name; } }
      const [bad, busy, low] = AREAS[area] || [.4, .4, .4], h = hash((e.name || 'lane' + (e.id >> 2)) + area), g = hash(area + (e.name || e.id));
      const wear = clamp(bad + (h - .5) * .7 + (e.rank >= 3 ? .1 : -.05), 0, 1);
      const style = e.rank >= 4 || (e.rank === 3 && g < .16) ? 'paver' : g > .72 ? 'concrete' : wear < .3 ? 'fresh' : wear > .62 ? 'worn' : 'plain';
      return { area, wear: style === 'concrete' ? wear * .6 : style === 'fresh' ? wear * .5 : wear, style, low, jam: e.rank <= 2 && busy > .6 && h > .42 ? clamp((h - .3) * busy * 1.5, 0, 1) : 0, busy: clamp(busy + (e.rank <= 2 ? .15 : -.15), 0, 1), holes: [], humps: [], works: [], pools: [] };
    });
    this.fill(city);
  }

  /** Everything placed along the streets. Offsets `o` are metres left of the edge's own direction. */
  fill(city) {
    const r = rng(4242), { nav } = this, keep = [...city.stores, ...city.drops, ...city.marks].map(s => s.stop).filter(Boolean), near = (x, z, d) => keep.some(q => Math.abs(q[0] - x) < d && Math.abs(q[1] - z) < d);
    const put = (list, f, rad) => { list.push(f); for (let i = Math.floor((f.x - rad) / FC); i <= Math.floor((f.x + rad) / FC); i++) for (let j = Math.floor((f.z - rad) / FC); j <= Math.floor((f.z + rad) / FC); j++) { const k = i * 65536 + j; (this.grid.get(k) || this.grid.set(k, []).get(k)).push(f); } return f; };
    const spot = (e, s, o) => { const a = nav.at(e, s); return { x: a.x + a.dz * o, z: a.z - a.dx * o, dx: a.dx, dz: a.dz, s, o }; };
    const decal = (cell, p, w, l, y = 0, turn = 0) => this.decals.push({ cell, x: p.x, z: p.z, dx: p.dx, dz: p.dz, w, l, y, turn });
    let sinceWork = 0;
    for (const e of nav.edges) {
      const I = this.info[e.id], half = e.w / 2, L = e.len, inS = () => 6 + r() * Math.max(0, L - 12); if (L < 14) continue;
      // works block most of one lane, so they only go where the other lane is wide enough
      if (e.rank <= 3 && e.w >= 7 && L > 75 && ++sinceWork > 11 && r() < .3) { const len = 9 + r() * 7, s0 = 26 + r() * (L - 52 - len), side = r() < .5 ? 1 : -1, c = spot(e, s0 + len / 2, side * (half - 1.45)); if (!near(c.x, c.z, 26)) { sinceWork = 0; const w = { e, s0, s1: s0 + len, side, wide: 2.7 }; I.works.push(w); this.works.push(w); put(this.muds, { t: 'mud', ...c, rx: 1.25, rz: len / 2 - .6, depth: .035, trench: true }, len / 2 + 1); } }
      const busy = s => I.works.some(w => s > w.s0 - 8 && s < w.s1 + 8);
      // potholes gather in clusters on worn roads
      for (let n = Math.floor(L / 34 * I.wear * I.wear * 2.1 + r() * .75); n > 0; n--) {
        const s0 = inS(), o0 = (r() * 2 - 1) * (half - 1); if (busy(s0)) continue;
        for (let k = 0, m = 1 + Math.floor(r() * (1 + I.wear * 3)); k < m; k++) { const s = clamp(s0 + (k ? (r() - .5) * 5 : 0), 4, L - 4), o = clamp(o0 + (k ? (r() - .5) * 2.4 : 0), -half + .6, half - .6), big = r() < .3 ? 1.35 : 1, rad = (.3 + r() * .28) * big, p = spot(e, s, o); if (near(p.x, p.z, 5)) continue; I.holes.push(put(this.holes, { t: 'hole', ...p, r: rad, depth: (.035 + r() * .045) * big }, rad)); decal(r() < .5 ? 0 : 1, p, rad * 2.7, rad * 2.7, 1, r() * 6.3); }
      }
      // cracks, tar patches, manholes, stains
      for (let n = Math.floor(L / 16 * (I.wear * 1.3 + .12) + r()); n > 0; n--) { const p = spot(e, inS(), (r() * 2 - 1) * (half - .9)); if (I.style !== 'paver') decal(r() < .55 ? 2 : 3, p, 1.2 + r() * 1.6, 1.8 + r() * 3, 0, r() < .5 ? 0 : r() * 6.3); }
      for (let n = Math.floor(L / 45 * (I.wear + .2) + r() * .8); n > 0; n--) { const p = spot(e, inS(), (r() * 2 - 1) * (half - 1.5)), w = .9 + r() * 1.3, l = 1.2 + r() * 2.8; decal(4, p, w * 2, l * 2, 0, 0); put([], { t: 'patch', ...p, w, l, h: .008 + r() * .014 }, Math.max(w, l) + .2); }
      for (let n = Math.floor(L / 60 + r()); n > 0; n--) { const p = spot(e, inS(), (r() < .5 ? .5 : -.5) * half); decal(7, p, 1.05, 1.05, 0, (r() - .5) * .16); put([], { t: 'lid', ...p, r: .4, h: r() < .5 ? -.022 : .016 }, .5); }
      for (let n = Math.floor(L / 30 * I.busy + r()); n > 0; n--) decal(10, spot(e, inS(), (r() * 2 - 1) * half * .7), 1.4 + r(), 3 + r() * 4, 0, 0);
      // speed breakers on the smaller streets, mostly before junctions and mid-lane
      if (e.rank >= 2 && L > 58 && r() < .5) { const s = r() < .5 ? L * (.42 + r() * .16) : (r() < .5 ? half + 13 : L - half - 13), p = spot(e, s, 0); if (!busy(s) && !near(p.x, p.z, 9)) I.humps.push(put(this.humps, { t: 'hump', ...p, half: half - .12, L: .55 + r() * .65, h: .055 + r() * .045, paint: r() < .72 }, half + 1)); }
      // water gathers in the low corners by the kerb
      for (let n = Math.floor(L / 95 * (I.low + .15) * 1.6 + r() * .55); n > 0; n--) { const side = r() < .5 ? 1 : -1, wide = r() < .22, p = spot(e, inS(), wide ? side * half * .3 : side * (half - 1.1)); if (busy(p.s)) continue; const rx = wide ? half * .95 : 1.2 + r() * 1.2, rz = wide ? 5 + r() * 5 : 2.2 + r() * 4; I.pools.push(put(this.pools, { t: 'pool', ...p, rx, rz, depth: wide ? .1 + r() * .06 : .04 + r() * .06, base: r() < .2 ? .35 + r() * .25 : 0 }, Math.max(rx, rz))); }
      for (let n = r() < I.wear * .4 ? 1 : 0; n > 0; n--) { const side = r() < .5 ? 1 : -1, p = spot(e, inS(), side * (half - .7)), rx = .7 + r() * .6, rz = 1.2 + r() * 2.2; put(this.muds, { t: 'mud', ...p, rx, rz, depth: .014 }, Math.max(rx, rz)); }
      // footpath: broken tiles and driveway ramps
      const wide = e.rank < 3 ? 2.6 : 1.7;
      for (const side of [1, -1]) {
        for (let n = Math.floor(L / 30 * (I.wear + .1) + r() * .8); n > 0; n--) { const p = spot(e, inS(), side * (half + wide * (.3 + r() * .4))), rad = .5 + r() * .6; if (this.near(p.x, p.z).sd < .3) continue; put(this.broken, { t: 'tile', ...p, r: rad }, rad); decal(8, p, rad * 2.3, rad * 2.3, 2, Math.floor(r() * 4) * Math.PI / 2); }
        for (let s = 10 + r() * 26; s < L - 9; s += 26 + r() * 34) { const p = spot(e, s, side * half); if (Math.abs(this.near(p.x, p.z).sd) > .1) continue; put(this.ramps, { t: 'ramp', ...p, nx: p.dz * side, nz: -p.dx * side, half: 1.1 + r() * .5, len: .75 }, 1.7); }
      }
    }
  }

  /** Put something that is already on the road somewhere else. */
  move(f, x, z, o) { const rad = Math.max(f.rx || 0, f.rz || 0, f.r || 0, 1) + 1; for (const l of this.grid.values()) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } Object.assign(f, { x, z, o }); for (let i = Math.floor((x - rad) / FC); i <= Math.floor((x + rad) / FC); i++) for (let j = Math.floor((z - rad) / FC); j <= Math.floor((z + rad) / FC); j++) { const k = i * 65536 + j; (this.grid.get(k) || this.grid.set(k, []).get(k)).push(f); } }

  /** Signed distance to the edge of the road (negative on the tarmac), and the street it belongs to. */
  near(x, z) {
    let a = 99, b = 99, E = null, ax = 0, az = 0, wide = 0; const list = this.seg.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)); if (!list) return { sd: 99, wide: 0, e: null };
    for (const [e, i] of list) {
      const p = e.pts[i - 1], q = e.pts[i], dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1, t = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / l2, 0, 1), d = Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t) - e.w / 2, l = Math.sqrt(l2), ux = dx / l, uz = dz / l;
      const w = e.rank < 3 ? 2.6 : 1.7; if (d < w + .4) wide = Math.max(wide, w);
      if (d < a) { if (E && Math.abs(ux * az - uz * ax) > .4) b = a; a = d; E = e; ax = ux; az = uz; } else if (d < b && Math.abs(ux * az - uz * ax) > .4) b = d;
    }
    const h = Math.max(2.93 - Math.abs(a - b), 0) / 2.93; return { sd: a - h * h * 2.93 / 4, wide, e: E };   // kerbs are rounded where streets meet
  }

  probe(x, z, out = {}) {
    const n = this.near(x, z), I = n.e ? this.info[n.e.id] : null, wear = I ? I.wear : .4;
    out.sd = n.sd; out.edge = n.e; out.water = 0; out.mud = 0; out.hole = null; out.hump = null; out.ramp = false; out.style = I?.style;
    const wob = (Math.sin(x * 2.1 + z * 1.3) + Math.sin(x * 1.1 - z * 2.7) + .6 * Math.sin(x * 4.3 + z * 3.7)) / 2.6;
    let y, rough;
    if (n.sd <= 0) { out.kind = 'road'; rough = I?.style === 'paver' ? .5 : I?.style === 'concrete' ? .16 : .08 + wear * .55; y = ROAD + wob * (.002 + rough * .013); if (I?.style === 'paver') y += Math.sin(x * 9 + z * 7) * .002; }
    else if (n.sd < n.wide + .5) { out.kind = 'walk'; rough = .35; y = ROAD + KERB * smooth(n.sd / .07) + wob * .005; }
    else { out.kind = 'soil'; rough = .9; y = -.02 + wob * .02; }
    for (const f of this.grid.get(Math.floor(x / FC) * 65536 + Math.floor(z / FC)) || []) {
      const dx = x - f.x, dz = z - f.z, u = dx * f.dx + dz * f.dz, v = dx * f.dz - dz * f.dx;
      if (f.t === 'hole') { const d = Math.hypot(dx, dz) / f.r; if (d < 1) { y -= f.depth * smooth((1 - d) * 2.2); out.hole = f; } }
      else if (f.t === 'hump') { if (Math.abs(u) < f.L && Math.abs(v) < f.half) { const c = Math.cos(u / f.L * Math.PI / 2); y += f.h * c * c * smooth((f.half - Math.abs(v)) / .35); out.hump = f; } }
      else if (f.t === 'pool') { const lv = Math.max(f.base, this.wet * 1.05); if (lv > .05) { const d = Math.hypot(v / f.rx, u / f.rz) / lv; if (d < 1) out.water = Math.max(out.water, f.depth * lv * (1 - d * d)); } }
      else if (f.t === 'mud') { const d = Math.hypot(v / f.rx, u / f.rz); if (d < 1) { out.mud = Math.max(out.mud, Math.min(1, (1 - d) * 3)); y -= f.depth * (1 - d) + wob * .008; } }
      else if (f.t === 'patch') { if (Math.abs(v) < f.w && Math.abs(u) < f.l) y += f.h; }
      else if (f.t === 'lid') { if (Math.hypot(dx, dz) < f.r) y += f.h; }
      else if (f.t === 'tile') { if (Math.hypot(dx, dz) < f.r) { rough = .95; y += Math.sin(x * 11 + z * 5) * .016 - .008; } }
      else if (f.t === 'ramp' && n.sd <= 0) { const q = dx * f.nx + dz * f.nz, w = dx * f.nz - dz * f.nx; if (Math.abs(w) < f.half && q > -f.len) { y = Math.max(y, ROAD + KERB * (1 + Math.min(0, q) / f.len)); out.ramp = true; } }
    }
    out.y = y; out.rough = rough; return out;
  }
}
