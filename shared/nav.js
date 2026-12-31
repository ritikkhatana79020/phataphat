// Street graph: snapping to roads, routing, and walking along a route.
// Used by the server (distances, demo riders) and by the browser (navigation).
const dm = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i] / 10, a[i + 1] / 10]); return o; };
const CELL = 60;

export class Nav {
  constructor(city) {
    this.nodes = dm(city.nodes);
    this.adj = this.nodes.map(() => []);
    this.grid = new Map();
    this.edges = city.edges.map(([a, b, w, rank, name, c], id) => {
      const pts = dm(c), cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const e = { id, a, b, w: w / 10, rank, name: city.names[name], pts, cum, len: cum.at(-1) };
      this.adj[a].push([b, id]); this.adj[b].push([a, id]);
      for (let i = 1; i < pts.length; i++) {
        const [x0, z0] = pts[i - 1], [x1, z1] = pts[i];
        for (let gx = Math.floor(Math.min(x0, x1) / CELL); gx <= Math.floor(Math.max(x0, x1) / CELL); gx++)
          for (let gz = Math.floor(Math.min(z0, z1) / CELL); gz <= Math.floor(Math.max(z0, z1) / CELL); gz++) {
            const k = gx + ',' + gz;
            if (!this.grid.has(k)) this.grid.set(k, []);
            this.grid.get(k).push([id, i]);
          }
      }
      return e;
    });
    this.blocks = new Map(); // street id -> what is in the way there for the moment, see toll()
    this.pairs();
  }

  /** The main roads are drawn on the map as two one-way halves, each running the way its points run, with the other half on
   *  its right. Marks those halves `one` and notes how far off the other is: `e.far` holds that distance every 2 m. */
  pairs() {
    const main = this.edges.filter(e => e.rank <= 1 && e.w >= 9);
    for (const e of main) { let n = 0; e.far = []; for (let s = 0; s <= e.len + 1.99; s += 2) { const d = this.other(e, s); e.far.push(d); if (d) n++; } e.one = n > e.far.length * .5; }
    // the odd short piece in the middle of a junction belongs with the pieces before and after it
    for (let k = 0; k < 3; k++) for (const e of main) if (!e.one && e.len < 16) { const a = this.at(e, 0), b = this.at(e, e.len), on = (n, p, into) => this.adj[n].some(([, id]) => { const f = this.edges[id]; if (f === e || !f.one || (into ? f.b : f.a) !== n) return false; const q = this.at(f, into ? f.len : 0); return q.dx * p.dx + q.dz * p.dz > .85; }); if (on(e.a, a, true) && on(e.b, b, false)) e.one = true; }
  }
  /** Metres to the right, from this point, to the half that runs the other way (0 if there is none). */
  other(e, s) {
    const p = this.at(e, s); let best = 0; const seen = new Set();
    for (let u = 0; u <= 24; u += 12) { const k = Math.floor((p.x - p.dz * u) / CELL) + ',' + Math.floor((p.z + p.dx * u) / CELL); if (seen.has(k)) continue; seen.add(k);
      for (const [id, i] of this.grid.get(k) || []) {
        const f = this.edges[id]; if (f === e || f.rank > 1 || f.w < 9) continue; const a = f.pts[i - 1], b = f.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < .3 || dx * p.dx + dz * p.dz > -.88 * l) continue;
        const t = ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / l / l; if (t < -.02 || t > 1.02) continue; const o = -((a[0] + dx * t - p.x) * p.dz - (a[1] + dz * t - p.z) * p.dx); if (o > 4.8 && o < 24 && (!best || o < best)) best = o;
      } }
    return best;
  }
  /** What a metre costs: riding against a one-way road is possible, but never worth it unless the way round is very long. */
  cost(e, fwd) { return e.one && !fwd ? 4 : 1; }
  /** Metres' worth of delay from roadworks or a crowd on this street between two points along it. blocks: id -> [{ s0, s1, toll }]. */
  toll(e, s0 = 0, s1 = e.len) { const l = this.blocks.get(e.id); if (!l) return 0; const lo = Math.min(s0, s1), hi = Math.max(s0, s1); let t = 0; for (const b of l) if (b.s1 > lo && b.s0 < hi) t += b.toll; return t; }
  /** The same, but only for what the rider has chosen to go round. */
  shun(dodge, e, s0 = 0, s1 = e.len) { if (!dodge?.size) return 0; const l = this.blocks.get(e.id); if (!l) return 0; const lo = Math.min(s0, s1), hi = Math.max(s0, s1); let t = 0; for (const b of l) if (dodge.has(b) && b.s1 > lo && b.s0 < hi) t += 900; return t; }

  /** Nearest point on any street. */
  snap(x, z, maxRing = 12) {
    let best = null;
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let r = 0; r <= maxRing; r++) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        for (const [id, k] of this.grid.get(gx + i + ',' + (gz + j)) || []) {
          const e = this.edges[id], [ax, az] = e.pts[k - 1], [bx, bz] = e.pts[k];
          const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
          const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
          if (!best || d < best.d) best = { edge: e, s: e.cum[k - 1] + Math.sqrt(l2) * t, x: px, z: pz, d };
        }
      }
      if (best && best.d <= r * CELL) break;   // nothing in a wider ring can be closer
    }
    return best;
  }

  at(e, s) {
    s = Math.max(0, Math.min(e.len, s));
    let i = 1; while (i < e.cum.length - 1 && e.cum[i] < s) i++;
    const seg = e.cum[i] - e.cum[i - 1] || 1, t = (s - e.cum[i - 1]) / seg;
    const [ax, az] = e.pts[i - 1], [bx, bz] = e.pts[i];
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: (bx - ax) / seg, dz: (bz - az) / seg };
  }

  slice(e, s0, s1) {
    const p = q => { const a = this.at(e, q); return [a.x, a.z]; };
    const lo = Math.min(s0, s1), hi = Math.max(s0, s1);
    const mid = e.pts.filter((_, i) => e.cum[i] > lo + .01 && e.cum[i] < hi - .01);
    const out = [p(lo), ...mid, p(hi)];
    return s0 <= s1 ? out : out.reverse();
  }

  /** Shortest way between two world points: { pts, dist, nodes }. Give the heading `h` of someone already moving
   *  and going back the way they came counts as `back` metres longer, so they are not told to turn round for nothing.
   *  Crowds, roadworks and closed streets do not change the way. Only those in `dodge`, a Set of blocks, are gone round. */
  route(from, to, { h = null, back = 70, dodge = null } = {}) {
    const A = this.snap(...from), B = this.snap(...to);
    if (!A || !B) return null;
    const a0 = this.at(A.edge, A.s), fwd = h === null ? 0 : Math.sin(h) * a0.dx - Math.cos(h) * a0.dz, toA = fwd > .3 ? back : 0, toB = fwd < -.3 ? back : 0;
    let direct = null;
    if (A.edge === B.edge) direct = { pts: this.slice(A.edge, A.s, B.s), dist: Math.abs(A.s - B.s), nodes: [] };
    const real = p => p.reduce((s, q, i) => i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0);
    const dist = new Map(), prev = new Map(), done = new Set(), heap = [];
    const est = n => Math.hypot(this.nodes[n][0] - B.x, this.nodes[n][1] - B.z);
    const push = (n, d) => {
      heap.push([d + est(n), n]);
      for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; }
      }
      return top[1];
    };
    for (const [n, d] of [[A.edge.a, A.s * this.cost(A.edge, false) + toA + this.shun(dodge, A.edge, 0, A.s)], [A.edge.b, A.edge.len - A.s + toB + this.shun(dodge, A.edge, A.s)]]) if (d < (dist.get(n) ?? Infinity)) { dist.set(n, d); prev.set(n, null); push(n, d); }
    while (heap.length) {
      const n = pop();
      if (done.has(n)) continue;
      done.add(n);
      if (done.has(B.edge.a) && done.has(B.edge.b)) break;
      for (const [m, id] of this.adj[n]) {
        const e = this.edges[id], d = dist.get(n) + e.len * this.cost(e, e.a === n) + this.shun(dodge, e);
        if (d < (dist.get(m) ?? Infinity)) { dist.set(m, d); prev.set(m, [n, id]); push(m, d); }
      }
    }
    const da = (dist.get(B.edge.a) ?? Infinity) + B.s + this.shun(dodge, B.edge, 0, B.s), db = (dist.get(B.edge.b) ?? Infinity) + (B.edge.len - B.s) * this.cost(B.edge, false) + this.shun(dodge, B.edge, B.s);
    const total = Math.min(da, db);
    if (direct && direct.dist * this.cost(A.edge, B.s >= A.s) + (Math.abs(A.s - B.s) < 25 ? 0 : B.s < A.s ? toA : toB) + this.shun(dodge, A.edge, A.s, B.s) <= total) return direct;
    if (!isFinite(total)) return null;
    const end = da <= db ? B.edge.a : B.edge.b, legs = [], nodes = [end];
    let n = end;
    while (prev.get(n)) { const [p, id] = prev.get(n); const e = this.edges[id]; legs.unshift(e.a === p ? e.pts : [...e.pts].reverse()); n = p; nodes.unshift(p); }
    const pts = this.slice(A.edge, A.s, n === A.edge.a ? 0 : A.edge.len);
    for (const l of legs) pts.push(...l.slice(1));
    pts.push(...this.slice(B.edge, end === B.edge.a ? 0 : B.edge.len, B.s).slice(1));
    return { pts, dist: real(pts), nodes };
  }
}

/** Position `d` metres along a polyline. */
export function along(pts, d) {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az);
    if (d <= l || i === pts.length - 1) { const t = l ? Math.min(1, d / l) : 0; return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, h: Math.atan2(bx - ax, -(bz - az)) }; }
    d -= l;
  }
  return { x: pts[0][0], z: pts[0][1], h: 0 };
}
